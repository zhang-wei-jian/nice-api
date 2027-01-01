import React, { useEffect, useRef, useState } from 'react';
import {
  Button,
  Col,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Typography,
} from '@douyinfe/semi-ui';
import { Bot, Brain, Code2 } from 'lucide-react';
import { API, showError, showSuccess } from '../../helpers';
import RefFlowWorkbench from './intelligence/RefFlowWorkbench';

const parseCreatorList = (raw) =>
  String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const METRIC_OPTIONS = [
  {
    value: 'intelligence',
    label: (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Brain size={14} /> 综合 (intelligence)
      </span>
    ),
  },
  {
    value: 'coding',
    label: (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Code2 size={14} /> 代码 (coding)
      </span>
    ),
  },
  {
    value: 'agentic',
    label: (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Bot size={14} /> 智能体 (agentic)
      </span>
    ),
  },
];

const parseTagRulesString = (raw) => {
  const s = String(raw || '').trim();
  if (s.startsWith('[')) {
    try {
      const arr = JSON.parse(s);
      if (Array.isArray(arr)) {
        return arr
          .map((r) => {
            const maxCand = Number(r.max_candidates || 0);
            const disabledList = Array.isArray(r.disabled_models)
              ? Array.from(
                  new Set(
                    r.disabled_models
                      .map((m) => String(m || '').trim())
                      .filter(Boolean)
                  )
                )
              : [];
            return {
              tag: String(r.tag || '').trim(),
              metric:
                r.metric === 'coding' || r.metric === 'agentic'
                  ? r.metric
                  : 'intelligence',
              creator: String(r.creator || '').trim(),
              ...(Array.isArray(r.custom_order) && r.custom_order.length > 0
                ? {
                    custom_order: r.custom_order
                      .map((m) => String(m || '').trim())
                      .filter(Boolean),
                  }
                : {}),
              ...(disabledList.length > 0
                ? { disabled_models: disabledList }
                : {}),
              ...(maxCand > 0 ? { max_candidates: maxCand } : {}),
            };
          })
          .filter((r) => r.tag);
      }
    } catch {
      // fall back to text parser
    }
  }
  return s
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const parts = p.split(':');
      const tag = String(parts[0] || '').trim();
      const metricRaw = String(parts[1] || '').trim().toLowerCase();
      const creator = String(parts[2] || '').trim();
      return {
        tag,
        metric:
          metricRaw === 'coding' || metricRaw === 'code'
            ? 'coding'
            : metricRaw === 'agentic' || metricRaw === 'agent'
            ? 'agentic'
            : 'intelligence',
        creator,
      };
    })
    .filter((r) => r.tag);
};

const formatTagRulesString = (rules) =>
  JSON.stringify(
    rules
      .filter((r) => String(r.tag || '').trim())
      .map((r) => ({
        tag: String(r.tag).trim(),
        metric: r.metric || 'intelligence',
        ...(String(r.creator || '').trim()
          ? { creator: String(r.creator).trim() }
          : {}),
        ...(Array.isArray(r.custom_order) && r.custom_order.length > 0
          ? { custom_order: r.custom_order }
          : {}),
        ...(Array.isArray(r.disabled_models) && r.disabled_models.length > 0
          ? { disabled_models: r.disabled_models }
          : {}),
        ...(Number(r.max_candidates || 0) > 0
          ? { max_candidates: Number(r.max_candidates) }
          : {}),
      }))
  );

const { Text } = Typography;

// 全局设置弹窗的表单字段：弹窗内只改 settingsDraft，保存成功后才回写 inputs
const SETTINGS_DRAFT_DEFAULTS = {
  'intelligence_setting.source': 'livebench',
  'intelligence_setting.api_key': '',
  'intelligence_setting.api_url': 'https://livebench.ai/',
  'intelligence_setting.sync_interval_hours': 24,
  'intelligence_setting.exclude_keywords':
    'mini,nano,lite,flash,haiku,tiny,small',
  'intelligence_setting.allow_fallback': true,
  'intelligence_setting.max_fallback_models': 3,
  'intelligence_setting.max_display_candidates': 8,
  'intelligence_setting.prefer_search': false,
};

const pickSettingsDraft = (src) => {
  const out = {};
  Object.keys(SETTINGS_DRAFT_DEFAULTS).forEach((k) => {
    out[k] =
      src && src[k] !== undefined ? src[k] : SETTINGS_DRAFT_DEFAULTS[k];
  });
  return out;
};

const SOURCE_OPTIONS = [
  {
    value: 'livebench',
    label: 'LiveBench 2.0（免费免 Key，推荐）',
  },
  {
    value: 'artificialanalysis',
    label: 'Artificial Analysis（需自备免费 API Key）',
  },
];

const IntelligenceSetting = () => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [ruleSaving, setRuleSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState(SETTINGS_DRAFT_DEFAULTS);
  const [selectedTag, setSelectedTag] = useState('');
  const [modelPageSize, setModelPageSize] = useState(20);
  const [modelSearch, setModelSearch] = useState('');
  const [onlyMatched, setOnlyMatched] = useState(false);
  const [tagEditOpen, setTagEditOpen] = useState(false);
  const [tagEditSaving, setTagEditSaving] = useState(false);
  const [tagEditForm, setTagEditForm] = useState({
    isAdd: false,
    oldTag: '',
    tag: '',
    metric: 'intelligence',
    creator: '',
  });
  const [inputs, setInputs] = useState({
    'intelligence_setting.enabled': false,
    'intelligence_setting.source': 'livebench',
    'intelligence_setting.api_key': '',
    'intelligence_setting.api_url': 'https://livebench.ai/',
    'intelligence_setting.sync_interval_hours': 24,
    'intelligence_setting.tags':
      'latest:intelligence,smart:intelligence,smart-code:coding,smart-agent:agentic',
    'intelligence_setting.exclude_keywords':
      'mini,nano,lite,flash,haiku,tiny,small',
    'intelligence_setting.allow_fallback': true,
    'intelligence_setting.max_fallback_models': 3,
    'intelligence_setting.max_display_candidates': 8,
    'intelligence_setting.prefer_search': false,
  });

  // 正在提交禁用/启用开关的模型集合：提交期间禁用对应行开关，防止连点
  const [togglingModels, setTogglingModels] = useState(() => new Set());
  // 最新 tags 字符串：连点开关时同步推进 ref，避免基于旧 state 互相覆盖
  const tagsRef = useRef(inputs['intelligence_setting.tags']);
  // tags 写入串行队列：保证连点时按提交顺序落库，最后一次一定生效
  const tagSaveQueueRef = useRef(Promise.resolve());

  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    model_name: '',
    intelligence_score: 0,
    coding_score: 0,
    agentic_score: 0,
    output_speed: 0,
    manual_locked: true,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const statusRes = await API.get('/api/intelligence/status');
      if (statusRes.data?.success) {
        const d = statusRes.data.data;
        setStatus(d);
        if (d?.config) {
          const serverTags =
            d.config.tags ||
            'latest:intelligence,smart:intelligence,smart-code:coding,smart-agent:agentic';
          // 服务端返回的 tags 是唯一可信来源：同步回 ref
          tagsRef.current = serverTags;
          setInputs((prev) => ({
            ...prev,
            'intelligence_setting.enabled': Boolean(d.config.enabled),
            'intelligence_setting.source': d.config.source || 'livebench',
            'intelligence_setting.api_key': '',
            'intelligence_setting.api_url':
              d.config.api_url || 'https://livebench.ai/',
            'intelligence_setting.sync_interval_hours':
              d.config.sync_interval_hours || 24,
            'intelligence_setting.tags': serverTags,
            'intelligence_setting.exclude_keywords':
              d.config.exclude_keywords ??
              'mini,nano,lite,flash,haiku,tiny,small',
            'intelligence_setting.allow_fallback': Boolean(
              d.config.allow_fallback
            ),
            'intelligence_setting.max_fallback_models':
              d.config.max_fallback_models || 3,
            'intelligence_setting.max_display_candidates':
              d.config.max_display_candidates || 8,
            'intelligence_setting.prefer_search': Boolean(
              d.config.prefer_search
            ),
          }));
        }
      } else {
        showError(statusRes.data?.message || '加载智力排行配置失败');
      }
    } catch (e) {
      showError('加载智力排行配置失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // 读取最新 tags（以 ref 为准，避免连点/异步保存期间读到旧 state）
  const readTags = () => tagsRef.current;

  // 所有 tags 写入都走串行队列：同步推进 ref → 请求按顺序落库
  const putTags = (nextTagsStr) => {
    tagsRef.current = nextTagsStr;
    const run = tagSaveQueueRef.current.then(async () => {
      try {
        const res = await API.put('/api/intelligence/settings', {
          tags: nextTagsStr,
        });
        if (res.data?.success) {
          setInputs((prev) => ({
            ...prev,
            'intelligence_setting.tags': nextTagsStr,
          }));
          if (res.data.data) setStatus(res.data.data);
          return { ok: true };
        }
        return { ok: false, message: res.data?.message || '保存失败' };
      } catch {
        return { ok: false, message: '保存失败' };
      }
    });
    tagSaveQueueRef.current = run.catch(() => ({ ok: false }));
    return run;
  };

  const handleToggleEnabled = async (checked) => {
    setInputs((prev) => ({
      ...prev,
      'intelligence_setting.enabled': checked,
    }));
    try {
      const res = await API.put('/api/intelligence/settings', {
        enabled: checked,
      });
      if (res.data?.success) {
        showSuccess(checked ? '已开启智能路由' : '已关闭智能路由');
        if (res.data.data) setStatus(res.data.data);
      } else {
        setInputs((prev) => ({
          ...prev,
          'intelligence_setting.enabled': !checked,
        }));
        showError(res.data?.message || '切换失败');
      }
    } catch {
      setInputs((prev) => ({
        ...prev,
        'intelligence_setting.enabled': !checked,
      }));
      showError('切换失败');
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const d = settingsDraft;
      const payload = {
        enabled: Boolean(inputs['intelligence_setting.enabled']),
        source: d['intelligence_setting.source'] || 'livebench',
        api_url: d['intelligence_setting.api_url'] || '',
        sync_interval_hours:
          Number(d['intelligence_setting.sync_interval_hours']) || 24,
        tags: readTags() || '',
        exclude_keywords: d['intelligence_setting.exclude_keywords'] || '',
        allow_fallback: Boolean(d['intelligence_setting.allow_fallback']),
        max_fallback_models:
          Number(d['intelligence_setting.max_fallback_models']) || 3,
        max_display_candidates:
          Number(d['intelligence_setting.max_display_candidates']) || 8,
        prefer_search: Boolean(d['intelligence_setting.prefer_search']),
      };
      if (String(d['intelligence_setting.api_key'] || '').trim()) {
        payload.api_key = String(d['intelligence_setting.api_key']).trim();
      }
      const res = await API.put('/api/intelligence/settings', payload);
      if (res.data?.success) {
        showSuccess('已保存智能路由配置');
        if (res.data.data) setStatus(res.data.data);
        // 只有保存成功才把草稿回写到工作台主状态
        setInputs((prev) => ({
          ...prev,
          ...pickSettingsDraft(d),
          'intelligence_setting.api_key': '',
        }));
        setSettingsDraft((prev) => ({
          ...prev,
          'intelligence_setting.api_key': '',
        }));
        setSettingsOpen(false);
      } else {
        showError(res.data?.message || '保存失败');
      }
    } catch (e) {
      showError(e.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await API.post('/api/intelligence/sync');
      if (res.data?.success) {
        const d = res.data.data;
        showSuccess(
          `同步成功：榜单 ${d.source_count} 个模型，匹配到 ${d.matched_count} 个启用模型`
        );
        setStatus(d.status);
      } else {
        showError(res.data?.message || '同步失败');
        if (res.data?.data) setStatus(res.data.data);
      }
    } catch (e) {
      showError('请求同步接口失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveManual = async () => {
    if (!manualForm.model_name.trim()) {
      showError('请输入模型名');
      return;
    }
    try {
      const res = await API.post('/api/intelligence/models', manualForm);
      if (res.data?.success) {
        showSuccess('已保存手动评分');
        setStatus(res.data.data);
        setManualModalOpen(false);
      } else {
        showError(res.data?.message || '保存失败');
      }
    } catch (e) {
      showError('保存手动评分失败');
    }
  };

  const handleDeleteModel = async (id) => {
    try {
      const res = await API.delete(`/api/intelligence/models/${id}`);
      if (res.data?.success) {
        showSuccess('已删除');
        await loadAll();
      } else {
        showError(res.data?.message || '删除失败');
      }
    } catch (e) {
      showError('删除失败');
    }
  };

  const handleSaveTagEdit = async () => {
    const newTag = String(tagEditForm.tag || '').trim();
    if (!newTag) {
      showError('标签名不能为空');
      return;
    }
    if (newTag.includes(',') || newTag.includes(':')) {
      showError('标签名不能包含逗号或冒号');
      return;
    }
    const rules = parseTagRulesString(readTags());
    const duplicate = rules.some(
      (r) => r.tag === newTag && (tagEditForm.isAdd || r.tag !== tagEditForm.oldTag)
    );
    if (duplicate) {
      showError(`标签 ${newTag} 已存在`);
      return;
    }
    if (!tagEditForm.isAdd && newTag === tagEditForm.oldTag) {
      setTagEditOpen(false);
      return;
    }
    const existingRule = !tagEditForm.isAdd
      ? rules.find((r) => r.tag === tagEditForm.oldTag)
      : null;
    const nextItem = tagEditForm.isAdd
      ? {
          tag: newTag,
          metric: tagEditForm.metric,
          creator: String(tagEditForm.creator || '').trim(),
        }
      : {
          ...existingRule,
          tag: newTag,
        };
    const nextRules = tagEditForm.isAdd
      ? [...rules, nextItem]
      : rules.map((r) => (r.tag === tagEditForm.oldTag ? nextItem : r));
    const nextTagsStr = formatTagRulesString(nextRules);
    setTagEditSaving(true);
    try {
      const r = await putTags(nextTagsStr);
      if (r.ok) {
        setSelectedTag(newTag);
        showSuccess(
          tagEditForm.isAdd
            ? `已添加标签：${newTag}`
            : `已重命名标签：${tagEditForm.oldTag} → ${newTag}`
        );
        setTagEditOpen(false);
      } else {
        showError(r.message || '保存失败');
      }
    } catch {
      showError('保存标签失败');
    } finally {
      setTagEditSaving(false);
    }
  };

  const handleRenameTag = async (oldTag, rawNewTag) => {
    const newTag = String(rawNewTag || '').trim();
    if (!newTag) {
      showError('标签名不能为空');
      return false;
    }
    if (newTag.includes(',') || newTag.includes(':')) {
      showError('标签名不能包含逗号或冒号');
      return false;
    }
    if (newTag === oldTag) return true;
    const rules = parseTagRulesString(readTags());
    if (rules.some((r) => r.tag === newTag && r.tag !== oldTag)) {
      showError(`标签 ${newTag} 已存在`);
      return false;
    }
    const existingRule = rules.find((r) => r.tag === oldTag);
    if (!existingRule) return false;
    const nextRules = rules.map((r) =>
      r.tag === oldTag ? { ...existingRule, tag: newTag } : r
    );
    const nextTagsStr = formatTagRulesString(nextRules);
    try {
      const r = await putTags(nextTagsStr);
      if (r.ok) {
        setSelectedTag(newTag);
        showSuccess(`已重命名标签：${oldTag} → ${newTag}`);
        return true;
      }
      showError(r.message || '保存失败');
      return false;
    } catch {
      showError('保存标签失败');
      return false;
    }
  };

  const confirmDeleteTag = (tagToDelete) => {
    const rules = parseTagRulesString(readTags());
    if (rules.length <= 1) {
      showError('至少保留一个标签');
      return;
    }
    Modal.confirm({
      title: `确定删除标签「${tagToDelete}」？`,
      content: '删除后该虚拟模型标签将立即失效，相关手动排序与禁用记录也会一并清除。',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { type: 'danger', theme: 'solid' },
      onOk: () => handleDeleteTag(tagToDelete),
    });
  };

  const handleDeleteTag = async (tagToDelete) => {
    const rules = parseTagRulesString(readTags());
    if (rules.length <= 1) {
      showError('至少保留一个标签');
      return;
    }
    const nextRules = rules.filter((r) => r.tag !== tagToDelete);
    const nextTagsStr = formatTagRulesString(nextRules);
    setTagEditSaving(true);
    try {
      const r = await putTags(nextTagsStr);
      if (r.ok) {
        if (selectedTag === tagToDelete && nextRules.length > 0) {
          setSelectedTag(nextRules[0].tag);
        }
        showSuccess(`已删除标签：${tagToDelete}`);
        setTagEditOpen(false);
      } else {
        showError(r.message || '删除失败');
      }
    } catch {
      showError('删除标签失败');
    } finally {
      setTagEditSaving(false);
    }
  };

  const saveTagRules = async (nextRules, successMsg) => {
    const nextTagsStr = formatTagRulesString(nextRules);
    const r = await putTags(nextTagsStr);
    if (r.ok) {
      if (successMsg) showSuccess(successMsg);
      return true;
    }
    showError(r.message || '保存失败');
    await loadAll();
    return false;
  };

  const handleSaveRuleDraft = async (tagName, patchObj) => {
    setRuleSaving(true);
    try {
      const rules = parseTagRulesString(readTags());
      const nextRules = rules.map((r) => {
        if (r.tag !== tagName) return r;
        const merged = { ...r, ...patchObj };
        if (patchObj.creator !== undefined) {
          const normalizeCreators = (raw) =>
            parseCreatorList(raw)
              .map((c) => c.toLowerCase())
              .sort()
              .join(',');
          if (
            normalizeCreators(r.creator) !== normalizeCreators(patchObj.creator)
          ) {
            // 只清手动排序；用户的 disabled_models 是独立偏好，不随厂商范围变化而丢失
            delete merged.custom_order;
          }
        }
        if (patchObj.custom_order === undefined) {
          delete merged.custom_order;
        }
        if (!merged.max_candidates || Number(merged.max_candidates) <= 0) {
          delete merged.max_candidates;
        }
        return merged;
      });
      return await saveTagRules(nextRules, `路由已保存 · ${tagName}`);
    } finally {
      setRuleSaving(false);
    }
  };

  const handleToggleModelDisabled = async (tagName, modelName, disable) => {
    const rules = parseTagRulesString(readTags());
    const nextRules = rules.map((r) => {
      if (r.tag !== tagName) return r;
      const current = Array.isArray(r.disabled_models) ? r.disabled_models : [];
      const nextDisabled = disable
        ? Array.from(new Set([...current, modelName]))
        : current.filter((m) => m !== modelName);
      const next = { ...r };
      if (nextDisabled.length > 0) {
        next.disabled_models = nextDisabled;
      } else {
        delete next.disabled_models;
      }
      return next;
    });
    setTogglingModels((prev) => {
      const next = new Set(prev);
      next.add(modelName);
      return next;
    });
    try {
      await saveTagRules(
        nextRules,
        disable ? `已禁用 ${modelName}` : `已启用 ${modelName}`
      );
    } finally {
      setTogglingModels((prev) => {
        const next = new Set(prev);
        next.delete(modelName);
        return next;
      });
    }
  };

  // 一键启用当前标签下所有已禁用模型（直接执行，不弹确认）
  const handleEnableAllModels = async (tagName) => {
    const rules = parseTagRulesString(readTags());
    const target = rules.find((r) => r.tag === tagName);
    const pending = Array.isArray(target?.disabled_models)
      ? target.disabled_models.slice()
      : [];
    if (pending.length === 0) return true;
    const nextRules = rules.map((r) => {
      if (r.tag !== tagName) return r;
      const { disabled_models, ...rest } = r;
      return rest;
    });
    setTogglingModels((prev) => {
      const next = new Set(prev);
      pending.forEach((m) => next.add(m));
      return next;
    });
    try {
      return await saveTagRules(
        nextRules,
        `已启用「${tagName}」的全部 ${pending.length} 个模型`
      );
    } finally {
      setTogglingModels((prev) => {
        const next = new Set(prev);
        pending.forEach((m) => next.delete(m));
        return next;
      });
    }
  };

  const handleResetTagOrder = async (tagName) => {
    const rules = parseTagRulesString(readTags());
    const nextRules = rules.map((r) => {
      if (r.tag !== tagName) return r;
      const { custom_order, ...rest } = r;
      return rest;
    });
    return await saveTagRules(
      nextRules,
      `已恢复「${tagName}」为默认自动排序`
    );
  };

  const tagList = Array.isArray(status?.tags) ? status.tags : [];

  const enabledModelSet = React.useMemo(
    () => new Set(status?.enabled_models || []),
    [status?.enabled_models]
  );

  const rankedModels = React.useMemo(() => {
    const rawList = status?.models || [];
    const groups = new Map();
    for (const item of rawList) {
      const boardKey =
        item.matched_source_slug ||
        item.matched_source_name ||
        `__manual__:${item.model_name}`;
      const boardName =
        item.matched_source_name ||
        item.matched_source_slug ||
        item.model_name;
      const isChannelModel = enabledModelSet.has(item.model_name);

      if (!groups.has(boardKey)) {
        groups.set(boardKey, {
          key: boardKey,
          id: item.id,
          board_name: boardName,
          intelligence_score: item.intelligence_score || 0,
          coding_score: item.coding_score || 0,
          agentic_score: item.agentic_score || 0,
          output_speed: item.output_speed || 0,
          source: item.source,
          manual_locked: Boolean(item.manual_locked),
          primary_model_name: item.model_name,
          matched_models: [],
        });
      }
      const g = groups.get(boardKey);
      if (isChannelModel) {
        if (!g.matched_models.includes(item.model_name)) {
          g.matched_models.push(item.model_name);
        }
      } else {
        // Prefer the raw board row as representative for score/id/source
        g.id = item.id;
        g.board_name = boardName;
        g.intelligence_score = item.intelligence_score || 0;
        g.coding_score = item.coding_score || 0;
        g.agentic_score = item.agentic_score || 0;
        g.output_speed = item.output_speed || 0;
        g.source = item.source;
        g.manual_locked = Boolean(item.manual_locked);
        g.primary_model_name = item.model_name;
      }
    }
    return Array.from(groups.values())
      .sort((a, b) => {
        if (b.intelligence_score !== a.intelligence_score) {
          return b.intelligence_score - a.intelligence_score;
        }
        if (b.coding_score !== a.coding_score) {
          return b.coding_score - a.coding_score;
        }
        if (b.agentic_score !== a.agentic_score) {
          return b.agentic_score - a.agentic_score;
        }
        return String(a.board_name).localeCompare(String(b.board_name));
      })
      .map((item, idx) => ({ ...item, rank: idx + 1 }));
  }, [status?.models, enabledModelSet]);

  const filteredRankedModels = React.useMemo(() => {
    const q = String(modelSearch || '').trim().toLowerCase();
    return rankedModels.filter((row) => {
      if (onlyMatched && (!row.matched_models || row.matched_models.length === 0)) {
        return false;
      }
      if (!q) return true;
      if (String(row.board_name || '').toLowerCase().includes(q)) {
        return true;
      }
      return (row.matched_models || []).some((m) =>
        String(m).toLowerCase().includes(q)
      );
    });
  }, [rankedModels, modelSearch, onlyMatched]);

  const allowFallback = Boolean(inputs['intelligence_setting.allow_fallback']);
  const globalLimit = allowFallback
    ? Number(inputs['intelligence_setting.max_fallback_models'] || 3)
    : 1;

  return (
    <Spin spinning={loading} size='large'>
      <RefFlowWorkbench
        status={status}
        globalEnabled={Boolean(inputs['intelligence_setting.enabled'])}
        globalLimit={globalLimit}
        allowFallback={allowFallback}
        syncing={syncing}
        saving={ruleSaving}
        tagList={tagList}
        selectedTag={selectedTag}
        onSelectTag={setSelectedTag}
        onToggleGlobal={handleToggleEnabled}
        onSyncNow={handleSyncNow}
        onOpenSettings={() => {
          // 每次打开弹窗都从主状态拷贝一份独立草稿，取消不污染主状态
          setSettingsDraft(pickSettingsDraft(inputs));
          setSettingsOpen(true);
        }}
        onOpenAddTag={() => {
          setTagEditForm({
            isAdd: true,
            oldTag: '',
            tag: '',
            metric: 'intelligence',
            creator: '',
          });
          setTagEditOpen(true);
        }}
        onOpenEditTag={(t) => {
          setTagEditForm({
            isAdd: false,
            oldTag: t.tag,
            tag: t.tag,
            metric: t.metric || 'intelligence',
            creator: t.creator || '',
          });
          setTagEditOpen(true);
        }}
        onRenameTag={handleRenameTag}
        onDeleteTag={confirmDeleteTag}
        onSaveRuleDraft={handleSaveRuleDraft}
        onResetOrder={handleResetTagOrder}
        onToggleModelDisabled={handleToggleModelDisabled}
        onEnableAllModels={handleEnableAllModels}
        togglingModels={togglingModels}
        filteredRankedModels={filteredRankedModels}
        modelSearch={modelSearch}
        onModelSearchChange={setModelSearch}
        onlyMatched={onlyMatched}
        onOnlyMatchedChange={setOnlyMatched}
        modelPageSize={modelPageSize}
        onModelPageSizeChange={setModelPageSize}
        onOpenManualAdd={() => {
          setManualForm({
            model_name: '',
            intelligence_score: 0,
            coding_score: 0,
            agentic_score: 0,
            output_speed: 0,
            manual_locked: true,
          });
          setManualModalOpen(true);
        }}
        onOpenEditScore={(row) => {
          setManualForm({
            model_name: row.matched_models?.[0] || row.primary_model_name,
            intelligence_score: row.intelligence_score || 0,
            coding_score: row.coding_score || 0,
            agentic_score: row.agentic_score || 0,
            output_speed: row.output_speed || 0,
            manual_locked: true,
          });
          setManualModalOpen(true);
        }}
        onDeleteModel={handleDeleteModel}
      />

      <Modal
        title='智能路由设置'
        visible={settingsOpen}
        width={620}
        confirmLoading={saving}
        onOk={handleSave}
        onCancel={() => setSettingsOpen(false)}
      >
        <Space vertical style={{ width: '100%' }} spacing='medium'>
          <Row gutter={12} style={{ width: '100%' }}>
            <Col span={12}>
              <Text strong>排行榜数据源</Text>
              <Select
                style={{ width: '100%', marginTop: 6 }}
                optionList={SOURCE_OPTIONS}
                value={settingsDraft['intelligence_setting.source']}
                onChange={(v) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    'intelligence_setting.source': v,
                    'intelligence_setting.api_url':
                      v === 'artificialanalysis'
                        ? 'https://artificialanalysis.ai/api/v2/language/models/free'
                        : 'https://livebench.ai/',
                  }))
                }
              />
            </Col>
            <Col span={12}>
              <Text strong>数据源地址</Text>
              <Input
                style={{ marginTop: 6 }}
                value={settingsDraft['intelligence_setting.api_url']}
                onChange={(v) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    'intelligence_setting.api_url': v,
                  }))
                }
              />
            </Col>
          </Row>

          {settingsDraft['intelligence_setting.source'] === 'artificialanalysis' && (
            <div style={{ width: '100%' }}>
              <Text strong>API Key</Text>
              <Input
                mode='password'
                style={{ marginTop: 6 }}
                placeholder={
                  status?.has_api_key
                    ? '已保存（留空则保持不变）'
                    : '请输入 x-api-key'
                }
                value={settingsDraft['intelligence_setting.api_key']}
                onChange={(v) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    'intelligence_setting.api_key': v,
                  }))
                }
              />
            </div>
          )}

          <div style={{ width: '100%' }}>
            <Text strong>模型版本排除词</Text>
            <Input
              style={{ marginTop: 6 }}
              value={settingsDraft['intelligence_setting.exclude_keywords']}
              onChange={(v) =>
                setSettingsDraft((prev) => ({
                  ...prev,
                  'intelligence_setting.exclude_keywords': v,
                }))
              }
            />
            <Text
              type='tertiary'
              size='small'
              style={{ display: 'block', marginTop: 4 }}
            >
              忽略带这些后缀的轻量版，防止大模型误匹配到 mini / flash 的分数
            </Text>
          </div>

          <Row gutter={12} style={{ width: '100%' }}>
            <Col span={6}>
              <Text strong>自动同步（小时）</Text>
              <InputNumber
                style={{ width: '100%', marginTop: 6 }}
                min={1}
                max={168}
                value={settingsDraft['intelligence_setting.sync_interval_hours']}
                onChange={(v) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    'intelligence_setting.sync_interval_hours': v || 24,
                  }))
                }
              />
            </Col>
            <Col span={6}>
              <Text strong>顺延候选上限</Text>
              <InputNumber
                style={{ width: '100%', marginTop: 6 }}
                min={1}
                max={20}
                value={settingsDraft['intelligence_setting.max_fallback_models']}
                onChange={(v) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    'intelligence_setting.max_fallback_models': v || 3,
                  }))
                }
              />
            </Col>
            <Col span={6}>
              <Text strong>队列显示数量</Text>
              <InputNumber
                style={{ width: '100%', marginTop: 6 }}
                min={1}
                max={100}
                value={settingsDraft['intelligence_setting.max_display_candidates']}
                onChange={(v) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    'intelligence_setting.max_display_candidates': v || 8,
                  }))
                }
              />
              <Text
                type='tertiary'
                size='small'
                style={{ display: 'block', marginTop: 4 }}
              >
                候选队列默认只展示前 N 个，其余折叠为「展开全部 (+N)」
              </Text>
            </Col>
            <Col
              span={6}
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                paddingBottom: 4,
              }}
            >
              <Space>
                <Text strong>失败自动顺延</Text>
                <Switch
                  checked={settingsDraft['intelligence_setting.allow_fallback']}
                  onChange={(v) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      'intelligence_setting.allow_fallback': v,
                    }))
                  }
                />
              </Space>
            </Col>
          </Row>
          <div style={{ width: '100%', paddingTop: 4 }}>
            <Space>
              <Text strong>同型号优先带 search 版本</Text>
              <Switch
                checked={settingsDraft['intelligence_setting.prefer_search']}
                onChange={(v) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    'intelligence_setting.prefer_search': v,
                  }))
                }
              />
            </Space>
            <Text
              type='tertiary'
              size='small'
              style={{ display: 'block', marginTop: 4 }}
            >
              得分相同时（如 gemini-helium 与 gemini-helium-search），优先选带 search 的模型
            </Text>
          </div>
        </Space>
      </Modal>

      <Modal
        title='手动添加或修改模型评分'
        visible={manualModalOpen}
        onOk={handleSaveManual}
        onCancel={() => setManualModalOpen(false)}
      >
        <Space vertical style={{ width: '100%' }}>
          <div style={{ width: '100%' }}>
            <Text strong>渠道模型名</Text>
            <Input
              style={{ marginTop: 4 }}
              value={manualForm.model_name}
              onChange={(v) =>
                setManualForm((prev) => ({ ...prev, model_name: v }))
              }
              placeholder='例如：claude-sonnet-4-5'
            />
          </div>
          <Row gutter={12} style={{ width: '100%' }}>
            <Col span={12}>
              <Text strong>综合智力分</Text>
              <InputNumber
                style={{ width: '100%', marginTop: 4 }}
                value={manualForm.intelligence_score}
                onChange={(v) =>
                  setManualForm((prev) => ({
                    ...prev,
                    intelligence_score: Number(v || 0),
                  }))
                }
              />
            </Col>
            <Col span={12}>
              <Text strong>代码分</Text>
              <InputNumber
                style={{ width: '100%', marginTop: 4 }}
                value={manualForm.coding_score}
                onChange={(v) =>
                  setManualForm((prev) => ({
                    ...prev,
                    coding_score: Number(v || 0),
                  }))
                }
              />
            </Col>
          </Row>
          <Row gutter={12} style={{ width: '100%' }}>
            <Col span={12}>
              <Text strong>Agent 分</Text>
              <InputNumber
                style={{ width: '100%', marginTop: 4 }}
                value={manualForm.agentic_score}
                onChange={(v) =>
                  setManualForm((prev) => ({
                    ...prev,
                    agentic_score: Number(v || 0),
                  }))
                }
              />
            </Col>
            <Col span={12}>
              <Text strong>输出速度 (t/s)</Text>
              <InputNumber
                style={{ width: '100%', marginTop: 4 }}
                value={manualForm.output_speed}
                onChange={(v) =>
                  setManualForm((prev) => ({
                    ...prev,
                    output_speed: Number(v || 0),
                  }))
                }
              />
            </Col>
          </Row>
          <Space>
            <Text strong>手动锁定（防止自动同步覆盖）</Text>
            <Switch
              checked={manualForm.manual_locked}
              onChange={(v) =>
                setManualForm((prev) => ({ ...prev, manual_locked: v }))
              }
            />
          </Space>
          <Text type='tertiary' size='small'>
            改分后将手动锁定该模型，不再随榜单同步
          </Text>
        </Space>
      </Modal>

      <Modal
        title={tagEditForm.isAdd ? '新建路由标签' : `重命名标签：${tagEditForm.oldTag}`}
        visible={tagEditOpen}
        width={400}
        confirmLoading={tagEditSaving}
        onOk={handleSaveTagEdit}
        onCancel={() => setTagEditOpen(false)}
        footer={
          <div
            style={{
              display: 'flex',
              justifyContent: tagEditForm.isAdd ? 'flex-end' : 'space-between',
              width: '100%',
            }}
          >
            {!tagEditForm.isAdd && (
              <Button
                type='danger'
                theme='light'
                loading={tagEditSaving}
                onClick={() => {
                  setTagEditOpen(false);
                  confirmDeleteTag(tagEditForm.oldTag);
                }}
              >
                删除标签
              </Button>
            )}
            <Space>
              <Button onClick={() => setTagEditOpen(false)}>取消</Button>
              <Button
                theme='solid'
                loading={tagEditSaving}
                onClick={handleSaveTagEdit}
              >
                {tagEditForm.isAdd ? '创建' : '保存'}
              </Button>
            </Space>
          </div>
        }
      >
        <Space vertical style={{ width: '100%' }} spacing='medium'>
          <div style={{ width: '100%' }}>
            <Text strong>标签名称</Text>
            <Input
              style={{ marginTop: 6 }}
              value={tagEditForm.tag}
              onChange={(v) =>
                setTagEditForm((prev) => ({ ...prev, tag: v }))
              }
              placeholder='例如：top 或 smart'
              onEnterPress={handleSaveTagEdit}
            />
          </div>
          {tagEditForm.isAdd ? (
            <>
              <div style={{ width: '100%' }}>
                <Text strong>排序维度</Text>
                <Select
                  style={{ width: '100%', marginTop: 6 }}
                  optionList={METRIC_OPTIONS}
                  value={tagEditForm.metric}
                  onChange={(v) =>
                    setTagEditForm((prev) => ({ ...prev, metric: v }))
                  }
                />
              </div>
              <div style={{ width: '100%' }}>
                <Text strong>厂商范围</Text>
                <Select
                  multiple
                  filter
                  showClear
                  placeholder='全部厂商（留空默认）'
                  style={{ width: '100%', marginTop: 6 }}
                  optionList={(status?.creators || []).map((c) => ({
                    value: c,
                    label: c,
                  }))}
                  value={parseCreatorList(tagEditForm.creator)}
                  onChange={(vals) => {
                    const arr = Array.isArray(vals) ? vals : [];
                    setTagEditForm((prev) => ({ ...prev, creator: arr.join(',') }));
                  }}
                />
              </div>
            </>
          ) : (
            <Text type='tertiary' size='small'>
              排序维度、顺延上限和厂商范围可直接在中间规则卡片中调整并保存。
            </Text>
          )}
        </Space>
      </Modal>
    </Spin>
  );
};

export default IntelligenceSetting;
