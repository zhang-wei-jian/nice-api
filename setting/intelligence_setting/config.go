package intelligence_setting

import (
	"encoding/json"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/setting/config"
)

// TagRule defines how a virtual model tag (e.g. "latest", "smart-code") maps to a ranking metric and optional creator filter.
type TagRule struct {
	Tag         string   `json:"tag"`
	Metric      string   `json:"metric"`                 // intelligence | coding | agentic
	Creator     string   `json:"creator,omitempty"`      // empty = all creators
	CustomOrder []string `json:"custom_order,omitempty"` // optional manually pinned candidate order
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
		Enabled:           false,
		Source:            SourceLiveBench,
		ApiKey:            "",
		ApiUrl:            DefaultLiveBenchUrl,
		SyncIntervalHours: 24,
		Tags:              DefaultTags,
		ExcludeKeywords:   DefaultExcludeKeywords,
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
		if err := json.Unmarshal([]byte(raw), &rules); err == nil {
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
				if tag != "" {
					out = append(out, TagRule{Tag: tag, Metric: metric, Creator: creator, CustomOrder: customOrder})
				}
			}
			if len(out) > 0 {
				return out
			}
		}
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
