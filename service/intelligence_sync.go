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

type CandidateScoreItem struct {
	ModelName string               `json:"model_name"`
	Score     float64              `json:"score"`
	Disabled  bool                 `json:"disabled,omitempty"`
	Channels  []model.BoundChannel `json:"channels,omitempty"`
}

type IntelligenceTagResolution struct {
	Tag             string               `json:"tag"`
	Metric          string               `json:"metric"`
	Creator         string               `json:"creator"`
	Winner          string               `json:"winner"`
	WinnerScore     float64              `json:"winner_score"`
	Candidates      []string             `json:"candidates"`
	TotalCandidates int                  `json:"total_candidates"`
	CustomOrder     []string             `json:"custom_order,omitempty"`
	DisabledModels  []string             `json:"disabled_models,omitempty"`
	MaxCandidates   int                  `json:"max_candidates,omitempty"`
	CandidateItems  []CandidateScoreItem `json:"candidate_items,omitempty"`
}

type IntelligenceConfigView struct {
	Enabled              bool   `json:"enabled"`
	Source               string `json:"source"`
	ApiUrl               string `json:"api_url"`
	SyncIntervalHours    int    `json:"sync_interval_hours"`
	Tags                 string `json:"tags"`
	ExcludeKeywords      string `json:"exclude_keywords"`
	AllowFallback        bool   `json:"allow_fallback"`
	MaxFallbackModels    int    `json:"max_fallback_models"`
	MaxDisplayCandidates int    `json:"max_display_candidates"`
	PreferSearch         bool   `json:"prefer_search"`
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
	Tags            []IntelligenceTagResolution `json:"tags"`
	Creators        []string                    `json:"creators"`
	EnabledModels   []string                    `json:"enabled_models"`
	Models          []*model.ModelIntelligence  `json:"models"`
	Logs            []IntelligenceSyncLog       `json:"logs"`
	ModelChannels   map[string][]model.BoundChannel `json:"model_channels,omitempty"`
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

func parseCreatorFilter(raw string) map[string]bool {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	res := make(map[string]bool)
	for _, p := range strings.Split(raw, ",") {
		c := strings.ToLower(strings.TrimSpace(p))
		if c != "" {
			res[c] = true
		}
	}
	if len(res) == 0 {
		return nil
	}
	return res
}

func buildCustomOrderRank(customOrder []string) map[string]int {
	if len(customOrder) == 0 {
		return nil
	}
	ranks := make(map[string]int, len(customOrder))
	for i, name := range customOrder {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		if _, exists := ranks[name]; !exists {
			ranks[name] = i
		}
	}
	if len(ranks) == 0 {
		return nil
	}
	return ranks
}

func buildStringSet(items []string) map[string]bool {
	if len(items) == 0 {
		return nil
	}
	set := make(map[string]bool, len(items))
	for _, s := range items {
		s = strings.TrimSpace(s)
		if s != "" {
			set[s] = true
		}
	}
	if len(set) == 0 {
		return nil
	}
	return set
}

func matchCreatorFilter(creator string, filter map[string]bool) bool {
	if len(filter) == 0 {
		return true
	}
	return filter[strings.ToLower(strings.TrimSpace(creator))]
}

// intelligenceCandidate is one routing candidate, either resolved live (ResolveIntelligenceTagCandidates)
// or rendered on the admin status page (GetIntelligenceStatus).
type intelligenceCandidate struct {
	name     string
	score    float64
	speed    float64
	disabled bool
}

// compareCandidate is the single source of truth for candidate ordering. Both the live routing
// and the status page must call it so the displayed order always matches the actual routing order.
// Priority: custom_order -> score -> prefer_search -> output_speed -> model version -> name.
func compareCandidate(a, b intelligenceCandidate, customRank map[string]int, preferSearch bool) bool {
	if customRank != nil {
		ra, oka := customRank[a.name]
		rb, okb := customRank[b.name]
		if oka && okb {
			return ra < rb
		}
		if oka != okb {
			return oka
		}
	}
	if a.score != b.score {
		return a.score > b.score
	}
	aSearch := strings.Contains(strings.ToLower(a.name), "search")
	bSearch := strings.Contains(strings.ToLower(b.name), "search")
	if aSearch != bSearch {
		if preferSearch {
			return aSearch
		}
		return !aSearch
	}
	if a.speed != b.speed {
		return a.speed > b.speed
	}
	if cmp := compareModelVersion(a.name, b.name); cmp != 0 {
		return cmp > 0
	}
	return a.name < b.name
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
	creatorFilterSet := parseCreatorFilter(creatorFilter)
	disabledSet := buildStringSet(rule.DisabledModels)

	enabledModels := collectEnabledModelsForGroup(usingGroup, userGroup)
	if len(enabledModels) == 0 {
		return nil, metric, true
	}

	cfg := intelligence_setting.GetIntelligenceSetting()
	preferSearch := cfg.PreferSearch
	candidates := make([]intelligenceCandidate, 0)
	tagNames := make(map[string]bool)
	for _, r := range intelligence_setting.ParseTagRules(cfg.Tags) {
		tagNames[r.Tag] = true
	}
	seenModels := make(map[string]bool)
	for _, item := range items {
		if tagNames[item.ModelName] {
			// 虚拟标签名不参与智能路由候选，避免标签自己或者别的标签互相选到
			continue
		}
		if disabledSet[item.ModelName] {
			continue
		}
		if _, exists := enabledModels[item.ModelName]; !exists {
			continue
		}
		if !matchCreatorFilter(item.Creator, creatorFilterSet) {
			continue
		}
		sc := scoreForMetric(item, metric)
		if sc <= 0 {
			continue
		}
		seenModels[item.ModelName] = true
		candidates = append(candidates, intelligenceCandidate{
			name:  item.ModelName,
			score: sc,
			speed: item.OutputSpeed,
		})
	}
	// Append unmatched enabled models (matching creatorFilter if set) at the tail as fallback.
	for modelName := range enabledModels {
		if seenModels[modelName] || tagNames[modelName] || disabledSet[modelName] {
			continue
		}
		if !matchCreatorFilter(inferCreatorFromModelName(modelName), creatorFilterSet) {
			continue
		}
		candidates = append(candidates, intelligenceCandidate{
			name:  modelName,
			score: 0,
			speed: 0,
		})
	}

	customRank := buildCustomOrderRank(rule.CustomOrder)
	sort.Slice(candidates, func(i, j int) bool {
		return compareCandidate(candidates[i], candidates[j], customRank, preferSearch)
	})

	maxN := cfg.MaxFallbackModels
	if rule.MaxCandidates > 0 {
		maxN = rule.MaxCandidates
	}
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

	// 一次性批量查询所有候选模型绑定的启用渠道，避免在循环里逐条查库
	candidateModelNames := make([]string, 0, len(enabledAll))
	for modelName := range enabledAll {
		candidateModelNames = append(candidateModelNames, modelName)
	}
	channelsByModel, chErr := model.GetBoundChannelsByModelsMap(candidateModelNames)
	if chErr != nil {
		common.SysError("failed to load bound channels for intelligence candidates: " + chErr.Error())
		channelsByModel = map[string][]model.BoundChannel{}
	}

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
	tagNames := make(map[string]bool)
	for _, r := range rules {
		tagNames[r.Tag] = true
	}
	tagResolutions := make([]IntelligenceTagResolution, 0, len(rules))
	for _, r := range rules {
		creatorFilter := strings.TrimSpace(r.Creator)
		creatorFilterSet := parseCreatorFilter(creatorFilter)
		disabledSet := buildStringSet(r.DisabledModels)
		var activeList []intelligenceCandidate
		var disabledList []intelligenceCandidate
		seenModels := make(map[string]bool)
		for _, item := range models {
			if tagNames[item.ModelName] {
				continue
			}
			if _, ok := enabledAll[item.ModelName]; !ok {
				continue
			}
			if !matchCreatorFilter(item.Creator, creatorFilterSet) {
				continue
			}
			sc := scoreForMetric(item, r.Metric)
			if sc <= 0 {
				continue
			}
			seenModels[item.ModelName] = true
			entry := intelligenceCandidate{name: item.ModelName, score: sc, speed: item.OutputSpeed, disabled: disabledSet[item.ModelName]}
			if entry.disabled {
				disabledList = append(disabledList, entry)
			} else {
				activeList = append(activeList, entry)
			}
		}
		for modelName := range enabledAll {
			if seenModels[modelName] || tagNames[modelName] {
				continue
			}
			if !matchCreatorFilter(inferCreatorFromModelName(modelName), creatorFilterSet) {
				continue
			}
			entry := intelligenceCandidate{name: modelName, score: 0, speed: 0, disabled: disabledSet[modelName]}
			if entry.disabled {
				disabledList = append(disabledList, entry)
			} else {
				activeList = append(activeList, entry)
			}
		}
		customRank := buildCustomOrderRank(r.CustomOrder)
		sortScored := func(slice []intelligenceCandidate) {
			sort.Slice(slice, func(i, j int) bool {
				return compareCandidate(slice[i], slice[j], customRank, preferSearch)
			})
		}
		sortScored(activeList)
		sortScored(disabledList)

		maxDisplay := cfg.MaxDisplayCandidates
		if maxDisplay <= 0 {
			maxDisplay = 8
		}
		candidateItems := make([]CandidateScoreItem, 0, len(activeList)+len(disabledList))
		for _, c := range activeList {
			candidateItems = append(candidateItems, CandidateScoreItem{
				ModelName: c.name,
				Score:     c.score,
				Disabled:  false,
				Channels:  channelsByModel[c.name],
			})
		}
		for _, c := range disabledList {
			candidateItems = append(candidateItems, CandidateScoreItem{
				ModelName: c.name,
				Score:     c.score,
				Disabled:  true,
				Channels:  channelsByModel[c.name],
			})
		}
		res := IntelligenceTagResolution{
			Tag:             r.Tag,
			Metric:          r.Metric,
			Creator:         creatorFilter,
			Candidates:      make([]string, 0),
			TotalCandidates: len(activeList),
			CustomOrder:     r.CustomOrder,
			DisabledModels:  r.DisabledModels,
			MaxCandidates:   r.MaxCandidates,
			CandidateItems:  candidateItems,
		}
		for i, c := range activeList {
			if i >= maxDisplay {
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

	enabledModelList := make([]string, 0, len(enabledAll))
	for m := range enabledAll {
		if !tagNames[m] {
			enabledModelList = append(enabledModelList, m)
		}
	}
	sort.Strings(enabledModelList)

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
			AllowFallback:        cfg.AllowFallback,
			MaxFallbackModels:    cfg.MaxFallbackModels,
			MaxDisplayCandidates: cfg.MaxDisplayCandidates,
			PreferSearch:         cfg.PreferSearch,
		},
		ReleaseDate:   releaseDate,
		LastSyncTime:  lastSyncTime,
		LastSyncOk:    lastSyncOk,
		LastSyncMsg:   lastSyncMsg,
		SourceCount:   sourceCount,
		MatchedCount:  matchedCount,
		Tags:          tagResolutions,
		Creators:      creators,
		EnabledModels: enabledModelList,
		Models:        models,
		Logs:          logs,
		ModelChannels: channelsByModel,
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
	tagNames := make(map[string]bool)
	for _, r := range intelligence_setting.ParseTagRules(cfg.Tags) {
		tagNames[r.Tag] = true
	}
	matched := 0
	for _, chModel := range enabledModels {
		if tagNames[chModel] {
			// 虚拟标签名本身不参与榜单匹配，避免标签给自己挂上某个榜单模型的分数
			continue
		}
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

// normalizeModelName lowercases a model name and drops every separator (-, _, space, /, : ...),
// keeping only letters, digits and '.', e.g. "deepseek-v4.1-flash-1017" -> "deepseekv4.1flash1017".
func normalizeModelName(s string) string {
	return nonAlnumRe.ReplaceAllString(strings.ToLower(s), "")
}

// modelFamilyWord returns the leading model family token, e.g. "gpt" for "gpt-6-sol",
// "deepseek" for "deepseek-v4.1-flash-1214", "qwen4" for "qwen4-35b-a3b".
func modelFamilyWord(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	if idx := strings.LastIndex(s, "/"); idx >= 0 && idx < len(s)-1 {
		s = s[idx+1:]
	}
	if idx := strings.Index(s, ":"); idx >= 0 && idx < len(s)-1 {
		s = s[idx+1:]
	}
	if idx := strings.IndexAny(s, "-_. "); idx >= 0 {
		s = s[:idx]
	}
	return s
}

const minModelMatchSimilarity = 0.70

// charSimilarity returns the Sørensen–Dice coefficient over adjacent character 2-grams (bigrams)
// of two normalized names: 2 * sharedBigrams / (lenBigrams(a) + lenBigrams(b)).
// Unlike single-character bags, bigrams preserve character order so unrelated names sharing a
// family prefix (e.g. "gemini-auto" vs "gemini-4-carbon") score much lower.
func charSimilarity(a, b string) float64 {
	ra := []rune(a)
	rb := []rune(b)
	if len(ra) < 2 || len(rb) < 2 {
		if a != "" && a == b {
			return 1
		}
		return 0
	}
	bag := make(map[string]int, len(ra)-1)
	for i := 0; i < len(ra)-1; i++ {
		bg := string(ra[i : i+2])
		bag[bg]++
	}
	shared := 0
	for i := 0; i < len(rb)-1; i++ {
		bg := string(rb[i : i+2])
		if bag[bg] > 0 {
			bag[bg]--
			shared++
		}
	}
	return 2 * float64(shared) / float64((len(ra)-1)+(len(rb)-1))
}

// matchChannelModelToEntries picks the benchmark entry whose name is most similar to the channel model:
// both names are split into adjacent 2-char bigrams (separators dropped), the entry with the highest
// bigram Dice coefficient (>= minModelMatchSimilarity) wins; ties go to the higher benchmark score.
// Exclude keywords (mini/flash/nano/...) must be present on both sides or neither, and the entry's
// model family word (gpt/gemini/claude/qwen4/...) must appear in the channel model name.
func matchChannelModelToEntries(channelModel string, entries []benchModelEntry, excludeKws []string) (benchModelEntry, bool) {
	chNorm := normalizeModelName(channelModel)
	if chNorm == "" {
		return benchModelEntry{}, false
	}
	chLower := strings.ToLower(channelModel)
	chHasExclude := make(map[string]bool, len(excludeKws))
	for _, kw := range excludeKws {
		if strings.Contains(chLower, kw) {
			chHasExclude[kw] = true
		}
	}

	var best benchModelEntry
	bestSim := 0.0
	found := false
	for _, e := range entries {
		srcText := strings.ToLower(e.Name + " " + e.Slug)
		mismatch := false
		for _, kw := range excludeKws {
			if strings.Contains(srcText, kw) != chHasExclude[kw] {
				mismatch = true
				break
			}
		}
		if mismatch {
			continue
		}
		family := modelFamilyWord(e.Slug)
		if family == "" || !strings.Contains(chNorm, family) {
			continue
		}
		sim := charSimilarity(chNorm, normalizeModelName(e.Slug))
		if sim < minModelMatchSimilarity {
			continue
		}
		if !found || sim > bestSim || (sim == bestSim && e.IntelScore > best.IntelScore) {
			best = e
			bestSim = sim
			found = true
		}
	}
	return best, found
}

// modelVersionNumbers returns the numeric version/date numbers in a model name, in order,
// e.g. "gpt-6.1-sol" -> [6.1], "deepseek-v4.1-flash-1214" -> [4.1, 1214].
func modelVersionNumbers(name string) []float64 {
	s := strings.ToLower(name)
	out := make([]float64, 0, 2)
	for i := 0; i < len(s); {
		if s[i] < '0' || s[i] > '9' {
			i++
			continue
		}
		j := i
		for j < len(s) && s[j] >= '0' && s[j] <= '9' {
			j++
		}
		if j+1 < len(s) && s[j] == '.' && s[j+1] >= '0' && s[j+1] <= '9' {
			j++
			for j < len(s) && s[j] >= '0' && s[j] <= '9' {
				j++
			}
		}
		if v, err := strconv.ParseFloat(s[i:j], 64); err == nil {
			out = append(out, v)
		}
		i = j
	}
	return out
}

// compareModelVersion returns >0 if a has the larger version numbers than b, <0 if smaller, 0 if equal.
func compareModelVersion(a, b string) int {
	va := modelVersionNumbers(a)
	vb := modelVersionNumbers(b)
	for i := 0; i < len(va) || i < len(vb); i++ {
		if i >= len(va) {
			return -1
		}
		if i >= len(vb) {
			return 1
		}
		if va[i] != vb[i] {
			if va[i] > vb[i] {
				return 1
			}
			return -1
		}
	}
	return 0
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
