package controller

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/intelligence_setting"
	"github.com/gin-gonic/gin"
)

func GetIntelligenceStatus(c *gin.Context) {
	status := service.GetIntelligenceStatus()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    status,
	})
}

type updateIntelligenceSettingsRequest struct {
	Enabled           *bool   `json:"enabled"`
	Source            *string `json:"source"`
	ApiKey            *string `json:"api_key"`
	ApiUrl            *string `json:"api_url"`
	SyncIntervalHours *int    `json:"sync_interval_hours"`
	Tags              *string `json:"tags"`
	ExcludeKeywords   *string `json:"exclude_keywords"`
	AllowFallback        *bool   `json:"allow_fallback"`
	MaxFallbackModels    *int    `json:"max_fallback_models"`
	MaxDisplayCandidates *int    `json:"max_display_candidates"`
	PreferSearch         *bool   `json:"prefer_search"`
}

func UpdateIntelligenceSettings(c *gin.Context) {
	var req updateIntelligenceSettingsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "参数错误: " + err.Error(),
		})
		return
	}
	saveOpt := func(key, val string) error {
		return model.UpdateOption(key, val)
	}
	if req.Enabled != nil {
		if err := saveOpt("intelligence_setting.enabled", strconv.FormatBool(*req.Enabled)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.Source != nil {
		src := strings.ToLower(strings.TrimSpace(*req.Source))
		if src != intelligence_setting.SourceArtificialAnalysis {
			src = intelligence_setting.SourceLiveBench
		}
		if err := saveOpt("intelligence_setting.source", src); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.ApiKey != nil && strings.TrimSpace(*req.ApiKey) != "" {
		if err := saveOpt("intelligence_setting.api_key", strings.TrimSpace(*req.ApiKey)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.ApiUrl != nil {
		if err := saveOpt("intelligence_setting.api_url", strings.TrimSpace(*req.ApiUrl)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.SyncIntervalHours != nil {
		hours := *req.SyncIntervalHours
		if hours < 1 {
			hours = 1
		}
		if err := saveOpt("intelligence_setting.sync_interval_hours", strconv.Itoa(hours)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.Tags != nil {
		tags := strings.TrimSpace(*req.Tags)
		if err := intelligence_setting.ValidateTagRulesRaw(tags); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"message": "标签配置不合法: " + err.Error(),
			})
			return
		}
		if err := saveOpt("intelligence_setting.tags", tags); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.ExcludeKeywords != nil {
		if err := saveOpt("intelligence_setting.exclude_keywords", strings.TrimSpace(*req.ExcludeKeywords)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.AllowFallback != nil {
		if err := saveOpt("intelligence_setting.allow_fallback", strconv.FormatBool(*req.AllowFallback)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.MaxFallbackModels != nil {
		maxN := *req.MaxFallbackModels
		if maxN < 1 {
			maxN = 1
		}
		if err := saveOpt("intelligence_setting.max_fallback_models", strconv.Itoa(maxN)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.MaxDisplayCandidates != nil {
		maxD := *req.MaxDisplayCandidates
		if maxD < 1 {
			maxD = 1
		}
		if maxD > 100 {
			maxD = 100
		}
		if err := saveOpt("intelligence_setting.max_display_candidates", strconv.Itoa(maxD)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	if req.PreferSearch != nil {
		if err := saveOpt("intelligence_setting.prefer_search", strconv.FormatBool(*req.PreferSearch)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": err.Error()})
			return
		}
	}
	service.ReloadIntelligenceCache()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    service.GetIntelligenceStatus(),
	})
}

func TriggerIntelligenceSync(c *gin.Context) {
	sourceCount, matchedCount, err := service.SyncModelIntelligences(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": err.Error(),
			"data":    service.GetIntelligenceStatus(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"source_count":  sourceCount,
			"matched_count": matchedCount,
			"status":        service.GetIntelligenceStatus(),
		},
	})
}

type upsertIntelligenceRequest struct {
	ModelName         string  `json:"model_name"`
	IntelligenceScore float64 `json:"intelligence_score"`
	CodingScore       float64 `json:"coding_score"`
	AgenticScore      float64 `json:"agentic_score"`
	OutputSpeed       float64 `json:"output_speed"`
	ManualLocked      bool    `json:"manual_locked"`
}

func UpsertModelIntelligence(c *gin.Context) {
	var req upsertIntelligenceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "参数错误: " + err.Error(),
		})
		return
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "model_name 不能为空",
		})
		return
	}
	item := &model.ModelIntelligence{
		ModelName:         req.ModelName,
		IntelligenceScore: req.IntelligenceScore,
		CodingScore:       req.CodingScore,
		AgenticScore:      req.AgenticScore,
		OutputSpeed:       req.OutputSpeed,
		ManualLocked:      req.ManualLocked,
		Source:            "manual",
	}
	if err := model.UpdateManualModelIntelligence(item); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}
	service.ReloadIntelligenceCache()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    service.GetIntelligenceStatus(),
	})
}

func DeleteModelIntelligence(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "无效的模型评分 ID",
		})
		return
	}
	if err := model.DeleteModelIntelligenceById(id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}
	service.ReloadIntelligenceCache()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
}
