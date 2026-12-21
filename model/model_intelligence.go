package model

import (
	"errors"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ModelIntelligence stores benchmark intelligence scores for models without modifying any original table.
type ModelIntelligence struct {
	Id                int     `json:"id" gorm:"primaryKey;autoIncrement"`
	ModelName         string  `json:"model_name" gorm:"type:varchar(255);uniqueIndex;not null"`
	MatchedSourceName string  `json:"matched_source_name" gorm:"type:varchar(255)"`
	MatchedSourceSlug string  `json:"matched_source_slug" gorm:"type:varchar(255)"`
	Creator           string  `json:"creator" gorm:"type:varchar(128)"`
	IntelligenceScore float64 `json:"intelligence_score" gorm:"default:0;index"`
	CodingScore       float64 `json:"coding_score" gorm:"default:0;index"`
	AgenticScore      float64 `json:"agentic_score" gorm:"default:0;index"`
	OutputSpeed       float64 `json:"output_speed" gorm:"default:0"`
	ManualLocked      bool    `json:"manual_locked" gorm:"default:false"`
	Source            string  `json:"source" gorm:"type:varchar(64)"`
	UpdatedTime       int64   `json:"updated_time" gorm:"bigint"`
}

func (ModelIntelligence) TableName() string {
	return "model_intelligences"
}

func GetAllModelIntelligences() ([]*ModelIntelligence, error) {
	var items []*ModelIntelligence
	err := DB.Order("intelligence_score DESC, coding_score DESC, agentic_score DESC, model_name ASC").Find(&items).Error
	return items, err
}

func GetModelIntelligenceByName(modelName string) (*ModelIntelligence, error) {
	var item ModelIntelligence
	err := DB.Where("model_name = ?", modelName).First(&item).Error
	if err != nil {
		return nil, err
	}
	return &item, nil
}

func UpsertModelIntelligence(item *ModelIntelligence) error {
	if item == nil || item.ModelName == "" {
		return errors.New("model_name is required")
	}
	item.UpdatedTime = time.Now().Unix()

	existing, err := GetModelIntelligenceByName(item.ModelName)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	// Respect manual locks during automatic sync.
	if existing != nil && existing.ManualLocked && !item.ManualLocked {
		return nil
	}

	return DB.Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "model_name"}},
		DoUpdates: clause.AssignmentColumns([]string{
			"matched_source_name",
			"matched_source_slug",
			"creator",
			"intelligence_score",
			"coding_score",
			"agentic_score",
			"output_speed",
			"manual_locked",
			"source",
			"updated_time",
		}),
	}).Create(item).Error
}

func DeleteModelIntelligenceById(id int) error {
	return DB.Where("id = ?", id).Delete(&ModelIntelligence{}).Error
}
