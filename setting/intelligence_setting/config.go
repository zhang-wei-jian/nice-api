package intelligence_setting

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

// TagRule defines how a virtual model tag (e.g. "latest", "smart-code") maps to a ranking metric and optional creator filter.
type TagRule struct {
	Tag            string   `json:"tag"`
	Metric         string   `json:"metric"`                    // intelligence | coding | agentic
	Creator        string   `json:"creator,omitempty"`         // empty = all creators
	CustomOrder    []string `json:"custom_order,omitempty"`    // optional manually pinned candidate order
	DisabledModels []string `json:"disabled_models,omitempty"` // models excluded from this tag's routing
	MaxCandidates  int      `json:"max_candidates,omitempty"`  // per-tag fallback limit; <=0 means use global max_fallback_models
}

// IntelligenceSetting stores configuration for automatic model intelligence ranking and tag routing.
type IntelligenceSetting struct {
	Enabled              bool   `json:"enabled"`
	Source               string `json:"source"` // livebench (free, no key) | artificialanalysis (requires free key)
	ApiKey               string `json:"api_key"`
	ApiUrl               string `json:"api_url"`
	SyncIntervalHours    int    `json:"sync_interval_hours"`
	Tags                 string `json:"tags"`
	ExcludeKeywords      string `json:"exclude_keywords"`
	AllowFallback        bool   `json:"allow_fallback"`
	MaxFallbackModels    int    `json:"max_fallback_models"`
	MaxDisplayCandidates int    `json:"max_display_candidates"`
	PreferSearch         bool   `json:"prefer_search"`
}

const (
	SourceLiveBench          = "livebench"
	SourceArtificialAnalysis = "artificialanalysis"

	DefaultLiveBenchUrl    = "https://livebench.ai/"
	DefaultAAApiUrl        = "https://artificialanalysis.ai/api/v2/language/models/free"
	DefaultApiUrl          = DefaultLiveBenchUrl
	DefaultTags            = "latest:intelligence,smart:intelligence,smart-code:coding,smart-agent:agentic"
	DefaultExcludeKeywords = "mini,nano,lite,flash,haiku,tiny,small"
)

var (
	intelligenceSetting = IntelligenceSetting{
		Enabled:              false,
		Source:               SourceLiveBench,
		ApiKey:               "",
		ApiUrl:               DefaultLiveBenchUrl,
		SyncIntervalHours:    24,
		Tags:                 DefaultTags,
		ExcludeKeywords:      DefaultExcludeKeywords,
		AllowFallback:        true,
		MaxFallbackModels:    3,
		MaxDisplayCandidates: 8,
		PreferSearch:         false,
	}
	mu           sync.RWMutex
	OnUpdateFunc func()
)

func init() {
	config.GlobalConfig.Register("intelligence_setting", &intelligenceSetting)
}

func NotifyUpdated() {
	if OnUpdateFunc != nil {
		OnUpdateFunc()
	}
}

func GetIntelligenceSetting() *IntelligenceSetting {
	mu.RLock()
	defer mu.RUnlock()
	copied := intelligenceSetting
	if strings.TrimSpace(copied.Source) == "" {
		copied.Source = SourceLiveBench
	}
	if copied.MaxDisplayCandidates <= 0 {
		copied.MaxDisplayCandidates = 8
	}
	return &copied
}

func IsEnabled() bool {
	mu.RLock()
	defer mu.RUnlock()
	return intelligenceSetting.Enabled
}

// ParseTagRules parses either a comma-separated "tag:metric" string or a JSON array of TagRule.
func ParseTagRules(raw string) []TagRule {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		raw = DefaultTags
	}
	if strings.HasPrefix(raw, "[") {
		var rules []TagRule
		if err := json.Unmarshal([]byte(raw), &rules); err != nil {
			// 以 '[' 开头说明配置的是 JSON 数组，解析失败时必须直接返回，
			// 不能回落到逗号分隔解析，否则会生成垃圾标签。
			common.SysError("intelligence_setting: 标签配置 JSON 解析失败: " + err.Error())
			return nil
		}
		out := make([]TagRule, 0, len(rules))
		for _, r := range rules {
			tag := strings.TrimSpace(r.Tag)
			metric := normalizeMetric(r.Metric)
			creator := strings.TrimSpace(r.Creator)
			var customOrder []string
			if len(r.CustomOrder) > 0 {
				seenOrder := make(map[string]struct{}, len(r.CustomOrder))
				for _, m := range r.CustomOrder {
					m = strings.TrimSpace(m)
					if m == "" {
						continue
					}
					if _, dup := seenOrder[m]; dup {
						continue
					}
					seenOrder[m] = struct{}{}
					customOrder = append(customOrder, m)
				}
			}
			var disabledModels []string
			if len(r.DisabledModels) > 0 {
				seenDisabled := make(map[string]struct{}, len(r.DisabledModels))
				for _, m := range r.DisabledModels {
					m = strings.TrimSpace(m)
					if m == "" {
						continue
					}
					if _, dup := seenDisabled[m]; dup {
						continue
					}
					seenDisabled[m] = struct{}{}
					disabledModels = append(disabledModels, m)
				}
			}
			maxCandidates := r.MaxCandidates
			if maxCandidates < 0 {
				maxCandidates = 0
			}
			if tag != "" {
				out = append(out, TagRule{
					Tag:            tag,
					Metric:         metric,
					Creator:        creator,
					CustomOrder:    customOrder,
					DisabledModels: disabledModels,
					MaxCandidates:  maxCandidates,
				})
			}
		}
		return out
	}
	parts := strings.Split(raw, ",")
	rules := make([]TagRule, 0, len(parts))
	seen := make(map[string]struct{})
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		kv := strings.SplitN(p, ":", 3)
		tag := strings.TrimSpace(kv[0])
		if tag == "" {
			continue
		}
		if _, exists := seen[tag]; exists {
			continue
		}
		seen[tag] = struct{}{}
		metric := "intelligence"
		if len(kv) >= 2 {
			metric = normalizeMetric(kv[1])
		}
		creator := ""
		if len(kv) == 3 {
			creator = strings.TrimSpace(kv[2])
		}
		rules = append(rules, TagRule{Tag: tag, Metric: metric, Creator: creator})
	}
	return rules
}

// ValidateTagRulesRaw checks the raw tags setting before it is persisted.
// Only JSON-array style configs (starting with '[') are validated; legacy comma-separated
// configs are accepted as-is. It rejects invalid JSON, empty tag names, duplicate tag names
// (case-insensitive) and negative max_candidates.
func ValidateTagRulesRaw(raw string) error {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || !strings.HasPrefix(trimmed, "[") {
		return nil
	}
	var rules []TagRule
	if err := json.Unmarshal([]byte(trimmed), &rules); err != nil {
		return fmt.Errorf("标签配置不是合法的 JSON 数组: %s", err.Error())
	}
	seen := make(map[string]struct{}, len(rules))
	for i, r := range rules {
		tag := strings.TrimSpace(r.Tag)
		if tag == "" {
			return fmt.Errorf("第 %d 条标签规则的 tag 不能为空", i+1)
		}
		key := strings.ToLower(tag)
		if _, dup := seen[key]; dup {
			return fmt.Errorf("标签名重复（不区分大小写）: %s", tag)
		}
		seen[key] = struct{}{}
		if r.MaxCandidates < 0 {
			return fmt.Errorf("标签 %s 的 max_candidates 不能为负数", tag)
		}
	}
	return nil
}

func normalizeMetric(m string) string {
	switch strings.ToLower(strings.TrimSpace(m)) {
	case "coding", "code":
		return "coding"
	case "agentic", "agent":
		return "agentic"
	default:
		return "intelligence"
	}
}

func ParseExcludeKeywords(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		k := strings.ToLower(strings.TrimSpace(p))
		if k != "" {
			out = append(out, k)
		}
	}
	return out
}
