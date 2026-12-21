package service

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/intelligence_setting"
)

type IntelligenceSyncLog struct {
	Time    int64  `json:"time"`
	Level   string `json:"level"` // info | warn | error
	Message string `json:"message"`
}

type IntelligenceTagResolution struct {
	Tag         string   `json:"tag"`
	Metric      string   `json:"metric"`
	Creator     string   `json:"creator"`
	Winner      string   `json:"winner"`
	WinnerScore float64  `json:"winner_score"`
	Candidates  []string `json:"candidates"`
}

type IntelligenceConfigView struct {
	Enabled           bool   `json:"enabled"`
	Source            string `json:"source"`
	ApiUrl            string `json:"api_url"`
	SyncIntervalHours int    `json:"sync_interval_hours"`
	Tags              string `json:"tags"`
	ExcludeKeywords   string `json:"exclude_keywords"`
	AllowFallback     bool   `json:"allow_fallback"`
	MaxFallbackModels int    `json:"max_fallback_models"`
	PreferSearch      bool   `json:"prefer_search"`
}

type IntelligenceStatus struct {
	Enabled      bool                        `json:"enabled"`
	Source       string                      `json:"source"`
	HasApiKey    bool                        `json:"has_api_key"`
	Config       IntelligenceConfigView      `json:"config"`
	ReleaseDate  string                      `json:"release_date"`
	LastSyncTime int64                       `json:"last_sync_time"`
	LastSyncOk   bool                        `json:"last_sync_ok"`
	LastSyncMsg  string                      `json:"last_sync_msg"`
	SourceCount  int                         `json:"source_count"`
	MatchedCount int                         `json:"matched_count"`
	Tags         []IntelligenceTagResolution `json:"tags"`
	Creators     []string                    `json:"creators"`
	Models       []*model.ModelIntelligence  `json:"models"`
	Logs         []IntelligenceSyncLog       `json:"logs"`
}

type benchModelEntry struct {
	Name        string
	Slug        string
	Creator     string
	IntelScore  float64
	CodingScore float64
	AgentScore  float64
	OutputSpeed float64
}

type intelligenceCache struct {
	mu           sync.RWMutex
	models       []*model.ModelIntelligence
	tagRules     map[string]intelligence_setting.TagRule
	releaseDate  string
	lastSyncTime int64
	lastSyncOk   bool
	lastSyncMsg  string
	sourceCount  int
	matchedCount int
	logs         []IntelligenceSyncLog
	syncing      bool
}

var (
	intelCache = &intelligenceCache{
		tagRules: make(map[string]intelligence_setting.TagRule),
	}
	intelTaskOnce sync.Once
	nonAlnumRe    = regexp.MustCompile(`[^a-z0-9.]+`)
	lbMainJSRe    = regexp.MustCompile(`src="([^"]*static/js/main\.[^"]+\.js)"`)
	lbDateRe      = regexp.MustCompile(`"(20\d{6})"`)
)

func addIntelLog(level, msg string) {
	intelCache.mu.Lock()
	defer intelCache.mu.Unlock()
	entry := IntelligenceSyncLog{
		Time:    time.Now().Unix(),
		Level:   level,
		Message: msg,
	}
	intelCache.logs = append([]IntelligenceSyncLog{entry}, intelCache.logs...)
	if len(intelCache.logs) > 50 {
		intelCache.logs = intelCache.logs[:50]
	}
}

// ReloadIntelligenceCache loads scores from DB and tag rules from settings into memory.
func ReloadIntelligenceCache() {
	cfg := intelligence_setting.GetIntelligenceSetting()
	rules := intelligence_setting.ParseTagRules(cfg.Tags)
	tagRules := make(map[string]intelligence_setting.TagRule, len(rules))
	for _, r := range rules {
		tagRules[r.Tag] = r
	}

	items, err := model.GetAllModelIntelligences()
	if err != nil {
		common.SysError("failed to reload model intelligences: " + err.Error())
		return
	}

	intelCache.mu.Lock()
	intelCache.models = items
	intelCache.tagRules = tagRules
	intelCache.mu.Unlock()
}

// IsIntelligenceTag returns true if tag is configured and feature is enabled.
func IsIntelligenceTag(tag string) bool {
	if !intelligence_setting.IsEnabled() {
		return false
	}
	intelCache.mu.RLock()
	_, ok := intelCache.tagRules[tag]
	intelCache.mu.RUnlock()
	return ok
}

// GetAvailableIntelligenceTagsForGroup returns configured virtual tags that currently resolve to at least one enabled scored model in group.
func GetAvailableIntelligenceTagsForGroup(usingGroup, userGroup string) []string {
	if !intelligence_setting.IsEnabled() {
		return nil
	}
	cfg := intelligence_setting.GetIntelligenceSetting()
	rules := intelligence_setting.ParseTagRules(cfg.Tags)
	if len(rules) == 0 {
		return nil
	}
	out := make([]string, 0, len(rules))
	for _, r := range rules {
		candidates, _, matched := ResolveIntelligenceTagCandidates(r.Tag, usingGroup, userGroup)
		if matched && len(candidates) > 0 {
			out = append(out, r.Tag)
		}
	}
	return out
}

func scoreForMetric(item *model.ModelIntelligence, metric string) float64 {
	if item == nil {
		return 0
	}
	switch metric {
	case "coding":
		if item.CodingScore > 0 {
			return item.CodingScore
		}
		return item.IntelligenceScore
	case "agentic":
		if item.AgenticScore > 0 {
			return item.AgenticScore
		}
		return item.IntelligenceScore
	default:
		return item.IntelligenceScore
	}
}

// ResolveIntelligenceTagCandidates returns ranked real models available in enabled channels for usingGroup.
func ResolveIntelligenceTagCandidates(tag, usingGroup, userGroup string) ([]string, string, bool) {
	if !intelligence_setting.IsEnabled() {
		return nil, "", false
	}

	intelCache.mu.RLock()
	rule, ok := intelCache.tagRules[tag]
	items := make([]*model.ModelIntelligence, len(intelCache.models))
	copy(items, intelCache.models)
	intelCache.mu.RUnlock()

	if !ok {
		return nil, "", false
	}
	metric := rule.Metric
	creatorFilter := strings.TrimSpace(rule.Creator)

	enabledModels := collectEnabledModelsForGroup(usingGroup, userGroup)
	if len(enabledModels) == 0 {
		return nil, metric, true
	}

	type scored struct {
		name  string
		score float64
		speed float64
	}
	cfg := intelligence_setting.GetIntelligenceSetting()
	preferSearch := cfg.PreferSearch
	candidates := make([]scored, 0)
	seenModels := make(map[string]bool)
	for _, item := range items {
		if _, exists := enabledModels[item.ModelName]; !exists {
			continue
		}
		if creatorFilter != "" && !strings.EqualFold(strings.TrimSpace(item.Creator), creatorFilter) {
			continue
		}
		sc := scoreForMetric(item, metric)
		if sc <= 0 {
			continue
		}
		seenModels[item.ModelName] = true
		candidates = append(candidates, scored{
			name:  item.ModelName,
			score: sc,
			speed: item.OutputSpeed,
		})
	}
	// Append unmatched enabled models (matching creatorFilter if set) at the tail as fallback.
	for modelName := range enabledModels {
		if seenModels[modelName] {
			continue
		}
		if creatorFilter != "" && !strings.EqualFold(inferCreatorFromModelName(modelName), creatorFilter) {
			continue
		}
		candidates = append(candidates, scored{
			name:  modelName,
			score: 0,
			speed: 0,
		})
	}

	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].score != candidates[j].score {
			return candidates[i].score > candidates[j].score
		}
		iSearch := strings.Contains(strings.ToLower(candidates[i].name), "search")
		jSearch := strings.Contains(strings.ToLower(candidates[j].name), "search")
		if iSearch != jSearch {
			if preferSearch {
				return iSearch
			}
			return !iSearch
		}
		if candidates[i].speed != candidates[j].speed {
			return candidates[i].speed > candidates[j].speed
		}
		return candidates[i].name < candidates[j].name
	})

	maxN := cfg.MaxFallbackModels
	if maxN <= 0 {
		maxN = 3
	}
	if !cfg.AllowFallback {
		maxN = 1
	}

	names := make([]string, 0, len(candidates))
	for i, c := range candidates {
		if i >= maxN {
			break
		}
		names = append(names, c.name)
	}
	return names, metric, true
}

func collectEnabledModelsForGroup(usingGroup, userGroup string) map[string]struct{} {
	set := make(map[string]struct{})
	if usingGroup == "" {
		for _, m := range model.GetEnabledModels() {
			set[m] = struct{}{}
		}
		return set
	}
	if usingGroup == "auto" && len(setting.GetAutoGroups()) > 0 {
		for _, g := range GetUserAutoGroup(userGroup) {
			for _, m := range model.GetGroupEnabledModels(g) {
				set[m] = struct{}{}
			}
		}
		return set
	}
	for _, m := range model.GetGroupEnabledModels(usingGroup) {
		set[m] = struct{}{}
	}
	return set
}

// GetIntelligenceStatus builds status payload for the admin settings tab.
func GetIntelligenceStatus() *IntelligenceStatus {
	ReloadIntelligenceCache()
	cfg := intelligence_setting.GetIntelligenceSetting()
	rules := intelligence_setting.ParseTagRules(cfg.Tags)

	enabledAll := collectEnabledModelsForGroup("", "")

	intelCache.mu.RLock()
	models := make([]*model.ModelIntelligence, len(intelCache.models))
	copy(models, intelCache.models)
	logs := make([]IntelligenceSyncLog, len(intelCache.logs))
	copy(logs, intelCache.logs)
	releaseDate := intelCache.releaseDate
	lastSyncTime := intelCache.lastSyncTime
	lastSyncOk := intelCache.lastSyncOk
	lastSyncMsg := intelCache.lastSyncMsg
	sourceCount := intelCache.sourceCount
	matchedCount := intelCache.matchedCount
	intelCache.mu.RUnlock()

	creatorSet := make(map[string]bool)
	for _, item := range models {
		c := strings.TrimSpace(item.Creator)
		if c != "" {
			creatorSet[c] = true
		}
	}
	creators := make([]string, 0, len(creatorSet))
	for c := range creatorSet {
		creators = append(creators, c)
	}
	sort.Strings(creators)

	preferSearch := cfg.PreferSearch
	tagResolutions := make([]IntelligenceTagResolution, 0, len(rules))
	for _, r := range rules {
		type scored struct {
			name  string
			score float64
		}
		creatorFilter := strings.TrimSpace(r.Creator)
		var list []scored
		seenModels := make(map[string]bool)
		for _, item := range models {
			if _, ok := enabledAll[item.ModelName]; !ok {
				continue
			}
			if creatorFilter != "" && !strings.EqualFold(strings.TrimSpace(item.Creator), creatorFilter) {
				continue
			}
			sc := scoreForMetric(item, r.Metric)
			if sc <= 0 {
				continue
			}
			seenModels[item.ModelName] = true
			list = append(list, scored{name: item.ModelName, score: sc})
		}
		for modelName := range enabledAll {
			if seenModels[modelName] {
				continue
			}
			if creatorFilter != "" && !strings.EqualFold(inferCreatorFromModelName(modelName), creatorFilter) {
				continue
			}
			list = append(list, scored{name: modelName, score: 0})
		}
		sort.Slice(list, func(i, j int) bool {
			if list[i].score != list[j].score {
				return list[i].score > list[j].score
			}
			iSearch := strings.Contains(strings.ToLower(list[i].name), "search")
			jSearch := strings.Contains(strings.ToLower(list[j].name), "search")
			if iSearch != jSearch {
				if preferSearch {
					return iSearch
				}
				return !iSearch
			}
			return list[i].name < list[j].name
		})
		res := IntelligenceTagResolution{
			Tag:        r.Tag,
			Metric:     r.Metric,
			Creator:    creatorFilter,
			Candidates: make([]string, 0),
		}
		for i, c := range list {
			if i >= 8 {
				break
			}
			res.Candidates = append(res.Candidates, c.name)
			if i == 0 {
				res.Winner = c.name
				res.WinnerScore = c.score
			}
		}
		tagResolutions = append(tagResolutions, res)
	}

	return &IntelligenceStatus{
		Enabled:   cfg.Enabled,
		Source:    cfg.Source,
		HasApiKey: strings.TrimSpace(cfg.ApiKey) != "",
		Config: IntelligenceConfigView{
			Enabled:           cfg.Enabled,
			Source:            cfg.Source,
			ApiUrl:            cfg.ApiUrl,
			SyncIntervalHours: cfg.SyncIntervalHours,
			Tags:              cfg.Tags,
			ExcludeKeywords:   cfg.ExcludeKeywords,
			AllowFallback:     cfg.AllowFallback,
			MaxFallbackModels: cfg.MaxFallbackModels,
			PreferSearch:      cfg.PreferSearch,
		},
		ReleaseDate:  releaseDate,
		LastSyncTime: lastSyncTime,
		LastSyncOk:   lastSyncOk,
		LastSyncMsg:  lastSyncMsg,
		SourceCount:  sourceCount,
		MatchedCount: matchedCount,
		Tags:         tagResolutions,
		Creators:     creators,
		Models:       models,
		Logs:         logs,
	}
}

// SyncModelIntelligences fetches ranking data from the configured source (default: LiveBench free/no-key).
func SyncModelIntelligences(ctx context.Context) (int, int, error) {
	intelCache.mu.Lock()
	if intelCache.syncing {
		intelCache.mu.Unlock()
		return 0, 0, fmt.Errorf("sync already in progress")
	}
	intelCache.syncing = true
	intelCache.mu.Unlock()

	defer func() {
		intelCache.mu.Lock()
		intelCache.syncing = false
		intelCache.mu.Unlock()
	}()

	cfg := intelligence_setting.GetIntelligenceSetting()
	source := strings.ToLower(strings.TrimSpace(cfg.Source))
	if source == "" {
		source = intelligence_setting.SourceLiveBench
	}

	var (
		entries     []benchModelEntry
		releaseDate string
		err         error
	)

	if source == intelligence_setting.SourceArtificialAnalysis {
		entries, err = fetchArtificialAnalysis(ctx, cfg)
	} else {
		source = intelligence_setting.SourceLiveBench
		entries, releaseDate, err = fetchLiveBench(ctx, cfg)
	}
	if err != nil {
		setSyncResult(false, err.Error(), 0, 0, releaseDate)
		addIntelLog("error", err.Error())
		return 0, 0, err
	}

	savedBoard := 0
	for _, e := range entries {
		item := &model.ModelIntelligence{
			ModelName:         e.Slug,
			MatchedSourceName: e.Name,
			MatchedSourceSlug: e.Slug,
			Creator:           e.Creator,
			IntelligenceScore: round1(e.IntelScore),
			CodingScore:       round1(e.CodingScore),
			AgenticScore:      round1(e.AgentScore),
			OutputSpeed:       round1(e.OutputSpeed),
			ManualLocked:      false,
			Source:            source,
		}
		if err := model.UpsertModelIntelligence(item); err == nil {
			savedBoard++
		}
	}

	enabledModels := model.GetEnabledModels()
	excludeKws := intelligence_setting.ParseExcludeKeywords(cfg.ExcludeKeywords)
	matched := 0
	for _, chModel := range enabledModels {
		best, ok := matchChannelModelToEntries(chModel, entries, excludeKws)
		if !ok {
			continue
		}
		item := &model.ModelIntelligence{
			ModelName:         chModel,
			MatchedSourceName: best.Name,
			MatchedSourceSlug: best.Slug,
			Creator:           best.Creator,
			IntelligenceScore: round1(best.IntelScore),
			CodingScore:       round1(best.CodingScore),
			AgenticScore:      round1(best.AgentScore),
			OutputSpeed:       round1(best.OutputSpeed),
			ManualLocked:      false,
			Source:            source,
		}
		if err := model.UpsertModelIntelligence(item); err != nil {
			addIntelLog("warn", fmt.Sprintf("保存模型 %s 分数失败: %s", chModel, err.Error()))
			continue
		}
		matched++
	}

	ReloadIntelligenceCache()
	msg := fmt.Sprintf("同步完成（%s）：榜单 %d 个模型", source, len(entries))
	if releaseDate != "" {
		msg += fmt.Sprintf("（期号 %s）", releaseDate)
	}
	msg += fmt.Sprintf("，已写入 %d 条，匹配当前启用渠道 %d 个", savedBoard, matched)
	setSyncResult(true, msg, len(entries), matched, releaseDate)
	addIntelLog("info", msg)
	return len(entries), matched, nil
}

func fetchLiveBench(ctx context.Context, cfg *intelligence_setting.IntelligenceSetting) ([]benchModelEntry, string, error) {
	baseURL := strings.TrimSpace(cfg.ApiUrl)
	if baseURL == "" || strings.Contains(baseURL, "artificialanalysis.ai") {
		baseURL = intelligence_setting.DefaultLiveBenchUrl
	}
	client := &http.Client{Timeout: 30 * time.Second}

	if strings.HasSuffix(strings.ToLower(baseURL), ".csv") {
		body, err := httpGetText(ctx, client, baseURL, nil)
		if err != nil {
			return nil, "", fmt.Errorf("请求 LiveBench CSV 失败: %w", err)
		}
		entries, err := parseLiveBenchCSV(body)
		return entries, "", err
	}

	baseURL = strings.TrimRight(baseURL, "/") + "/"
	indexHTML, err := httpGetText(ctx, client, baseURL, nil)
	if err != nil {
		return nil, "", fmt.Errorf("请求 LiveBench 首页失败: %w", err)
	}

	jsMatch := lbMainJSRe.FindStringSubmatch(string(indexHTML))
	if len(jsMatch) < 2 {
		return nil, "", fmt.Errorf("未在 LiveBench 首页找到前端 bundle")
	}
	jsPath := strings.TrimPrefix(jsMatch[1], "./")
	jsURL := baseURL + strings.TrimPrefix(jsPath, "/")

	jsBody, err := httpGetText(ctx, client, jsURL, nil)
	if err != nil {
		return nil, "", fmt.Errorf("请求 LiveBench JS bundle 失败: %w", err)
	}

	dateMatches := lbDateRe.FindAllStringSubmatch(string(jsBody), -1)
	dates := make([]string, 0, len(dateMatches))
	seen := make(map[string]bool)
	for _, m := range dateMatches {
		d := m[1]
		if !seen[d] {
			seen[d] = true
			dates = append(dates, d)
		}
	}
	if len(dates) == 0 {
		return nil, "", fmt.Errorf("未在 LiveBench bundle 中解析到期号")
	}
	sort.Strings(dates)
	latestDate := dates[len(dates)-1]

	var lastErr error
	for i := len(dates) - 1; i >= 0 && i >= len(dates)-3; i-- {
		d := dates[i]
		csvURL := fmt.Sprintf("%sdata/%s/table.csv", baseURL, d)
		csvBody, err := httpGetText(ctx, client, csvURL, nil)
		if err != nil {
			lastErr = err
			continue
		}
		entries, err := parseLiveBenchCSV(csvBody)
		if err != nil {
			lastErr = err
			continue
		}
		if len(entries) > 0 {
			return entries, d, nil
		}
	}
	if lastErr != nil {
		return nil, latestDate, fmt.Errorf("拉取 LiveBench table.csv 失败: %w", lastErr)
	}
	return nil, latestDate, fmt.Errorf("LiveBench 榜单为空")
}

func parseLiveBenchCSV(raw []byte) ([]benchModelEntry, error) {
	r := csv.NewReader(bytes.NewReader(raw))
	rows, err := r.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("解析 CSV 失败: %w", err)
	}
	if len(rows) < 2 {
		return nil, fmt.Errorf("LiveBench CSV 行数不足")
	}

	header := rows[0]
	colIdx := make(map[string]int, len(header))
	for i, h := range header {
		colIdx[strings.ToLower(strings.TrimSpace(h))] = i
	}
	modelCol, ok := colIdx["model"]
	if !ok {
		return nil, fmt.Errorf("LiveBench CSV 缺少 model 列")
	}

	entries := make([]benchModelEntry, 0, len(rows)-1)
	for _, row := range rows[1:] {
		if modelCol >= len(row) {
			continue
		}
		name := strings.TrimSpace(row[modelCol])
		if name == "" {
			continue
		}
		var sum float64
		var count int
		var coding, agentic float64

		for colName, idx := range colIdx {
			if colName == "model" || idx >= len(row) {
				continue
			}
			val, err := strconv.ParseFloat(strings.TrimSpace(row[idx]), 64)
			if err != nil {
				continue
			}
			sum += val
			count++
			if colName == "coding" {
				coding = val
			} else if colName == "long_agentic" || colName == "agentic" {
				agentic = val
			}
		}
		if count == 0 {
			continue
		}
		overall := sum / float64(count)
		entries = append(entries, benchModelEntry{
			Name:        name,
			Slug:        name,
			Creator:     inferCreatorFromModelName(name),
			IntelScore:  overall,
			CodingScore: coding,
			AgentScore:  agentic,
		})
	}
	return entries, nil
}

func fetchArtificialAnalysis(ctx context.Context, cfg *intelligence_setting.IntelligenceSetting) ([]benchModelEntry, error) {
	apiKey := strings.TrimSpace(cfg.ApiKey)
	if apiKey == "" {
		return nil, fmt.Errorf("使用 Artificial Analysis 数据源需要先填写 API Key；也可切换回免费的 LiveBench（免 Key）")
	}
	apiUrl := strings.TrimSpace(cfg.ApiUrl)
	if apiUrl == "" || strings.Contains(apiUrl, "livebench.ai") {
		apiUrl = intelligence_setting.DefaultAAApiUrl
	}
	client := &http.Client{Timeout: 30 * time.Second}
	body, err := httpGetText(ctx, client, apiUrl, map[string]string{
		"x-api-key": apiKey,
		"Accept":    "application/json",
	})
	if err != nil {
		return nil, fmt.Errorf("请求 Artificial Analysis 接口失败: %w", err)
	}
	return parseAAModels(body)
}

func httpGetText(ctx context.Context, client *http.Client, url string, headers map[string]string) ([]byte, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; nice-api-intelligence/1.0)")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 16<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("HTTP %d: %s", resp.StatusCode, truncateStr(string(body), 200))
	}
	return body, nil
}

func setSyncResult(ok bool, msg string, sourceCount, matchedCount int, releaseDate string) {
	intelCache.mu.Lock()
	intelCache.lastSyncTime = time.Now().Unix()
	intelCache.lastSyncOk = ok
	intelCache.lastSyncMsg = msg
	if releaseDate != "" {
		intelCache.releaseDate = releaseDate
	}
	if sourceCount > 0 {
		intelCache.sourceCount = sourceCount
	}
	if matchedCount >= 0 {
		intelCache.matchedCount = matchedCount
	}
	intelCache.mu.Unlock()
}

func parseAAModels(raw []byte) ([]benchModelEntry, error) {
	var envelope struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal(raw, &envelope); err != nil {
		return nil, err
	}
	if len(envelope.Data) == 0 {
		return nil, fmt.Errorf("榜单 data 为空")
	}

	entries := make([]benchModelEntry, 0, len(envelope.Data))
	for _, m := range envelope.Data {
		name := asString(m["name"])
		slug := asString(m["slug"])
		if slug == "" {
			slug = name
		}
		if name == "" && slug == "" {
			continue
		}
		creator := ""
		if mc, ok := m["model_creator"].(map[string]any); ok {
			creator = asString(mc["name"])
		}
		var intelScore, codingScore, agentScore float64
		if ev, ok := m["evaluations"].(map[string]any); ok {
			intelScore = firstFloat(ev, "artificial_analysis_intelligence_index", "intelligence_index", "intelligence")
			codingScore = firstFloat(ev, "artificial_analysis_coding_index", "coding_index", "coding")
			agentScore = firstFloat(ev, "artificial_analysis_agentic_index", "agentic_index", "agentic")
		}
		var speed float64
		if perf, ok := m["performance_v3"].(map[string]any); ok {
			speed = firstFloat(perf, "median_output_tokens_per_second", "output_tokens_per_second", "mean_output_tokens_per_second")
		}
		if speed == 0 {
			speed = firstFloat(m, "median_output_tokens_per_second", "output_speed")
		}
		if intelScore == 0 && codingScore == 0 && agentScore == 0 {
			continue
		}
		entries = append(entries, benchModelEntry{
			Name:        name,
			Slug:        slug,
			Creator:     creator,
			IntelScore:  intelScore,
			CodingScore: codingScore,
			AgentScore:  agentScore,
			OutputSpeed: speed,
		})
	}
	return entries, nil
}

func inferCreatorFromModelName(name string) string {
	l := strings.ToLower(name)
	switch {
	case strings.Contains(l, "claude"):
		return "Anthropic"
	case strings.Contains(l, "gpt") || strings.Contains(l, "o1") || strings.Contains(l, "o3") || strings.Contains(l, "o4"):
		return "OpenAI"
	case strings.Contains(l, "gemini"):
		return "Google"
	case strings.Contains(l, "deepseek"):
		return "DeepSeek"
	case strings.Contains(l, "qwen"):
		return "Qwen"
	case strings.Contains(l, "glm"):
		return "Zhipu"
	case strings.Contains(l, "grok"):
		return "xAI"
	case strings.Contains(l, "llama"):
		return "Meta"
	case strings.Contains(l, "mistral"):
		return "Mistral"
	default:
		return ""
	}
}

func matchChannelModelToEntries(channelModel string, entries []benchModelEntry, excludeKws []string) (benchModelEntry, bool) {
	chNorm := normalizeTokens(channelModel)
	if len(chNorm) == 0 {
		return benchModelEntry{}, false
	}
	chVersions := extractVersionTokens(chNorm)
	chNames := extractNameTokens(chNorm)
	chLower := strings.ToLower(channelModel)
	chHasExclude := make(map[string]bool)
	for _, kw := range excludeKws {
		if strings.Contains(chLower, kw) {
			chHasExclude[kw] = true
		}
	}

	var best benchModelEntry
	bestScore := 0.0

	for _, e := range entries {
		srcText := strings.ToLower(e.Name + " " + e.Slug)
		mismatch := false
		for _, kw := range excludeKws {
			srcHas := strings.Contains(srcText, kw)
			if srcHas != chHasExclude[kw] {
				mismatch = true
				break
			}
		}
		if mismatch {
			continue
		}

		srcTokens := normalizeTokens(e.Slug + " " + e.Name)
		if len(srcTokens) == 0 {
			continue
		}

		// Require exact version match (e.g. "6" != "6.3", "6.1" != "6.2")
		// AND exact non-version model family/variant tokens (e.g. "astra" != "luna", "sol" != "terra").
		srcVersions := extractVersionTokens(srcTokens)
		if !sameStringSlice(chVersions, srcVersions) {
			continue
		}
		srcNames := extractNameTokens(srcTokens)
		if !sameStringSlice(chNames, srcNames) {
			continue
		}

		score := 1.0
		if score > bestScore || (score == bestScore && e.IntelScore > best.IntelScore) {
			bestScore = score
			best = e
		}
	}
	return best, bestScore >= 1.0
}

func extractNameTokens(tokens []string) []string {
	out := make([]string, 0, len(tokens))
	seen := make(map[string]bool)
	for _, t := range tokens {
		v := strings.TrimPrefix(t, "v")
		if v != "" && isVersionNumber(v) {
			continue
		}
		if !seen[t] {
			seen[t] = true
			out = append(out, t)
		}
	}
	sort.Strings(out)
	return out
}

// extractVersionTokens returns all numeric version tokens (e.g. "6", "6.3", "5.5", "4.1").
// Pure numeric tokens or "v" + numeric tokens are treated as version identifiers.
func extractVersionTokens(tokens []string) []string {
	out := make([]string, 0, 2)
	seen := make(map[string]bool)
	for _, t := range tokens {
		v := strings.TrimPrefix(t, "v")
		if v == "" || !isVersionNumber(v) {
			continue
		}
		if !seen[v] {
			seen[v] = true
			out = append(out, v)
		}
	}
	sort.Strings(out)
	return out
}

func isVersionNumber(s string) bool {
	hasDigit := false
	for _, r := range s {
		if r >= '0' && r <= '9' {
			hasDigit = true
		} else if r == '.' {
			continue
		} else {
			return false
		}
	}
	return hasDigit && !strings.HasPrefix(s, ".") && !strings.HasSuffix(s, ".")
}

func sameStringSlice(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func normalizeTokens(s string) []string {
	s = strings.ToLower(s)
	if idx := strings.LastIndex(s, "/"); idx >= 0 && idx < len(s)-1 {
		s = s[idx+1:]
	}
	s = nonAlnumRe.ReplaceAllString(s, " ")
	parts := strings.Fields(s)
	seen := make(map[string]bool, len(parts))
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if len(p) == 8 && isAllDigits(p) {
			continue
		}
		if p == "preview" || p == "latest" || p == "instruct" || p == "max" || p == "high" || p == "medium" || p == "low" || p == "search" {
			continue
		}
		if !seen[p] {
			seen[p] = true
			out = append(out, p)
		}
	}
	return out
}

func isAllDigits(s string) bool {
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return len(s) > 0
}

func round1(f float64) float64 {
	return float64(int(f*10+0.5)) / 10
}

func asString(v any) string {
	if s, ok := v.(string); ok {
		return strings.TrimSpace(s)
	}
	return ""
}

func firstFloat(m map[string]any, keys ...string) float64 {
	for _, k := range keys {
		if v, ok := m[k]; ok {
			switch n := v.(type) {
			case float64:
				return n
			case int:
				return float64(n)
			}
		}
	}
	return 0
}

func truncateStr(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "..."
}

// StartIntelligenceSyncTask launches a lightweight background ticker for automatic sync.
func StartIntelligenceSyncTask() {
	intelTaskOnce.Do(func() {
		intelligence_setting.OnUpdateFunc = ReloadIntelligenceCache
		ReloadIntelligenceCache()
		go func() {
			ticker := time.NewTicker(10 * time.Minute)
			defer ticker.Stop()
			for range ticker.C {
				cfg := intelligence_setting.GetIntelligenceSetting()
				if !cfg.Enabled {
					continue
				}
				if cfg.Source == intelligence_setting.SourceArtificialAnalysis && strings.TrimSpace(cfg.ApiKey) == "" {
					continue
				}
				intervalHours := cfg.SyncIntervalHours
				if intervalHours <= 0 {
					intervalHours = 24
				}
				intelCache.mu.RLock()
				last := intelCache.lastSyncTime
				intelCache.mu.RUnlock()
				if last == 0 || time.Since(time.Unix(last, 0)) >= time.Duration(intervalHours)*time.Hour {
					_, _, _ = SyncModelIntelligences(context.Background())
				}
			}
		}()
	})
}
