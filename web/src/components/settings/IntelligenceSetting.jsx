import React, { useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Divider,
  Input,
  InputNumber,
  Popover,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  TabPane,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  Modal,
} from '@douyinfe/semi-ui';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Bot,
  Brain,
  Code2,
  Crown,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { API, showError, showSuccess } from '../../helpers';

const DRAG_TAG_RGB_CSS = `
@property --nice-rgb-angle {
  syntax: '<angle>';
  initial-value: 0deg;
  inherits: false;
}
@keyframes nice-rgb-spin {
  to {
    --nice-rgb-angle: 360deg;
  }
}
.nice-drag-tag {
  position: relative;
  display: inline-flex;
  padding: 1.5px;
  border-radius: 5px;
}
.nice-drag-tag::before {
  content: '';
  position: absolute;
  inset: 0;
  padding: 1.5px;
  border-radius: 5px;
  background: conic-gradient(
    from var(--nice-rgb-angle),
    rgba(96, 165, 250, 0.8),
    rgba(167, 139, 250, 0.8),
    rgba(244, 114, 182, 0.7),
    rgba(52, 211, 153, 0.8),
    rgba(96, 165, 250, 0.8)
  );
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  opacity: 0;
  transition: opacity 0.25s ease;
  pointer-events: none;
}
.nice-drag-tag:hover::before,
.nice-drag-tag.is-dragging::before {
  opacity: 1;
  animation: nice-rgb-spin 3.5s linear infinite;
}
.nice-drag-tag > .semi-tag {
  position: relative;
  z-index: 1;
  margin: 0 !important;
}
`;

const SortableCandidateTag = ({ id, index }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    cursor: isDragging ? 'grabbing' : 'grab',
    display: 'inline-flex',
    touchAction: 'none',
    userSelect: 'none',
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`nice-drag-tag${isDragging ? ' is-dragging' : ''}`}
      {...attributes}
      {...listeners}
    >
      <Tag color={index === 0 ? 'green' : 'grey'}>
        #{index + 1} {id}
      </Tag>
    </div>
  );
};

const CandidateQueueCell = ({ row, onReorder, onReset }) => {
  const list = Array.isArray(row.candidates) ? row.candidates : [];
  const isCustom =
    Array.isArray(row.custom_order) && row.custom_order.length > 0;
  const total = Number(row.total_candidates || list.length);
  const hiddenCount = Math.max(0, total - list.length);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  if (list.length === 0) {
    return '-';
  }

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = list.indexOf(active.id);
    const newIndex = list.indexOf(over.id);
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
    const nextList = arrayMove(list, oldIndex, newIndex);
    onReorder(row.tag, nextList);
  };

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={list} strategy={rectSortingStrategy}>
          {list.map((m, idx) => (
            <SortableCandidateTag key={m} id={m} index={idx} />
          ))}
        </SortableContext>
      </DndContext>
      {hiddenCount > 0 && (
        <Tooltip
          content={`当前共 ${total} 个候选模型，还有 ${hiddenCount} 个未显示；可在「设置 → 候选队列显示数量」调整`}
        >
          <Tag color='grey' type='ghost' size='small'>
            +{hiddenCount}
          </Tag>
        </Tooltip>
      )}
      {isCustom && (
        <>
          <Tooltip content='已手动锁定顺序，榜单同步不会覆盖（下线模型自动跳过，新模型排在末尾）'>
            <Tag color='orange' type='light' size='small'>
              <span
                style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
              >
                <Lock size={10} /> 手动
              </span>
            </Tag>
          </Tooltip>
          <Tooltip content='恢复默认自动排序'>
            <Button
              size='small'
              theme='borderless'
              type='tertiary'
              icon={<RotateCcw size={13} />}
              onClick={() => onReset(row.tag)}
              style={{ padding: '0 4px', height: 22 }}
            />
          </Tooltip>
        </>
      )}
    </div>
  );
};

const renderMetricIcon = (metric, size = 13) => {
  if (metric === 'coding') return <Code2 size={size} />;
  if (metric === 'agentic') return <Bot size={size} />;
  return <Brain size={size} />;
};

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
          .map((r) => ({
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
          }))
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
      }))
  );

const { Text, Title } = Typography;

const formatTime = (ts) => {
  if (!ts) return '从未';
  try {
    return new Date(ts * 1000).toLocaleString();
  } catch {
    return String(ts);
  }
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
  const [status, setStatus] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelPageSize, setModelPageSize] = useState(10);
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
          setInputs((prev) => ({
            ...prev,
            'intelligence_setting.enabled': Boolean(d.config.enabled),
            'intelligence_setting.source': d.config.source || 'livebench',
            'intelligence_setting.api_key': '',
            'intelligence_setting.api_url':
              d.config.api_url || 'https://livebench.ai/',
            'intelligence_setting.sync_interval_hours':
              d.config.sync_interval_hours || 24,
            'intelligence_setting.tags':
              d.config.tags ||
              'latest:intelligence,smart:intelligence,smart-code:coding,smart-agent:agentic',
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
      const payload = {
        enabled: Boolean(inputs['intelligence_setting.enabled']),
        source: inputs['intelligence_setting.source'] || 'livebench',
        api_url: inputs['intelligence_setting.api_url'] || '',
        sync_interval_hours:
          Number(inputs['intelligence_setting.sync_interval_hours']) || 24,
        tags: inputs['intelligence_setting.tags'] || '',
        exclude_keywords: inputs['intelligence_setting.exclude_keywords'] || '',
        allow_fallback: Boolean(inputs['intelligence_setting.allow_fallback']),
        max_fallback_models:
          Number(inputs['intelligence_setting.max_fallback_models']) || 3,
        max_display_candidates:
          Number(inputs['intelligence_setting.max_display_candidates']) || 8,
        prefer_search: Boolean(inputs['intelligence_setting.prefer_search']),
      };
      if (String(inputs['intelligence_setting.api_key'] || '').trim()) {
        payload.api_key = String(inputs['intelligence_setting.api_key']).trim();
      }
      const res = await API.put('/api/intelligence/settings', payload);
      if (res.data?.success) {
        showSuccess('已保存智能路由配置');
        if (res.data.data) setStatus(res.data.data);
        setInputs((prev) => ({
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
    const rules = parseTagRulesString(inputs['intelligence_setting.tags']);
    const duplicate = rules.some(
      (r) => r.tag === newTag && (tagEditForm.isAdd || r.tag !== tagEditForm.oldTag)
    );
    if (duplicate) {
      showError(`标签 ${newTag} 已存在`);
      return;
    }
    const existingRule = !tagEditForm.isAdd
      ? rules.find((r) => r.tag === tagEditForm.oldTag)
      : null;
    const nextCreator = String(tagEditForm.creator || '').trim();
    const normalizeCreators = (raw) =>
      parseCreatorList(raw)
        .map((c) => c.toLowerCase())
        .sort()
        .join(',');
    const creatorChanged =
      !tagEditForm.isAdd &&
      normalizeCreators(existingRule?.creator) !== normalizeCreators(nextCreator);
    const nextItem = {
      tag: newTag,
      metric: tagEditForm.metric,
      creator: nextCreator,
      ...(!creatorChanged && existingRule?.custom_order?.length
        ? { custom_order: existingRule.custom_order }
        : {}),
    };
    const nextRules = tagEditForm.isAdd
      ? [...rules, nextItem]
      : rules.map((r) => (r.tag === tagEditForm.oldTag ? nextItem : r));
    const nextTagsStr = formatTagRulesString(nextRules);
    setTagEditSaving(true);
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
        showSuccess(
          tagEditForm.isAdd
            ? `已添加标签：${newTag}`
            : `已更新标签：${tagEditForm.oldTag} → ${newTag}`
        );
        setTagEditOpen(false);
      } else {
        showError(res.data?.message || '保存失败');
      }
    } catch {
      showError('保存标签失败');
    } finally {
      setTagEditSaving(false);
    }
  };

  const handleDeleteTag = async (tagToDelete) => {
    const rules = parseTagRulesString(inputs['intelligence_setting.tags']);
    if (rules.length <= 1) {
      showError('至少保留一个标签');
      return;
    }
    const nextRules = rules.filter((r) => r.tag !== tagToDelete);
    const nextTagsStr = formatTagRulesString(nextRules);
    setTagEditSaving(true);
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
        showSuccess(`已删除标签：${tagToDelete}`);
        setTagEditOpen(false);
      } else {
        showError(res.data?.message || '删除失败');
      }
    } catch {
      showError('删除标签失败');
    } finally {
      setTagEditSaving(false);
    }
  };

  const handleReorderTagCandidates = async (tagName, newOrder) => {
    const rules = parseTagRulesString(inputs['intelligence_setting.tags']);
    const nextRules = rules.map((r) =>
      r.tag === tagName ? { ...r, custom_order: newOrder } : r
    );
    const nextTagsStr = formatTagRulesString(nextRules);
    // Optimistically update UI for instant drag feedback
    setStatus((prev) => {
      if (!prev || !Array.isArray(prev.tags)) return prev;
      return {
        ...prev,
        tags: prev.tags.map((t) =>
          t.tag === tagName
            ? { ...t, candidates: newOrder, custom_order: newOrder }
            : t
        ),
      };
    });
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
        showSuccess(`已保存「${tagName}」的手动排序`);
      } else {
        showError(res.data?.message || '保存排序失败');
        await loadAll();
      }
    } catch {
      showError('保存排序失败');
      await loadAll();
    }
  };

  const handleResetTagOrder = async (tagName) => {
    const rules = parseTagRulesString(inputs['intelligence_setting.tags']);
    const nextRules = rules.map((r) => {
      if (r.tag !== tagName) return r;
      const { custom_order, ...rest } = r;
      return rest;
    });
    const nextTagsStr = formatTagRulesString(nextRules);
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
        showSuccess(`已恢复「${tagName}」为默认自动排序`);
      } else {
        showError(res.data?.message || '恢复默认失败');
      }
    } catch {
      showError('恢复默认失败');
    }
  };

  const tagColumns = [
    {
      title: '模型标签',
      dataIndex: 'tag',
      render: (v, row) => (
        <Tag
          color='blue'
          style={{ cursor: 'pointer' }}
          suffixIcon={<Pencil size={12} style={{ opacity: 0.75 }} />}
          onClick={() => {
            setTagEditForm({
              isAdd: false,
              oldTag: v,
              tag: v,
              metric: row.metric || 'intelligence',
              creator: row.creator || '',
            });
            setTagEditOpen(true);
          }}
        >
          {v}
        </Tag>
      ),
    },
    {
      title: '排序指标',
      dataIndex: 'metric',
      render: (v) => (
        <Tag color='cyan'>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {renderMetricIcon(v, 12)}
            {v === 'coding' ? '代码 (coding)' : v === 'agentic' ? '智能体 (agentic)' : '综合智力 (intelligence)'}
          </span>
        </Tag>
      ),
    },
    {
      title: '厂商范围',
      dataIndex: 'creator',
      render: (v) => {
        const list = parseCreatorList(v);
        if (list.length === 0) return <Tag color='grey'>全部厂商</Tag>;
        return (
          <Space wrap size={4}>
            {list.map((c) => (
              <Tag key={c} color='indigo'>
                {c}
              </Tag>
            ))}
          </Space>
        );
      },
    },
    {
      title: '顺延候选队列',
      dataIndex: 'candidates',
      render: (_list, row) => (
        <CandidateQueueCell
          row={row}
          onReorder={handleReorderTagCandidates}
          onReset={handleResetTagOrder}
        />
      ),
    },
  ];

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

  const modelColumns = [
    {
      title: '排行榜',
      dataIndex: 'board_name',
      render: (v, row) => {
        const baseStyle = {
          minWidth: 34,
          justifyContent: 'center',
        };
        const rankStyle =
          row.rank === 1
            ? { ...baseStyle, backgroundColor: '#111827', color: '#f9fafb', fontWeight: 600 }
            : row.rank === 2
            ? { ...baseStyle, backgroundColor: 'rgba(17, 24, 39, 0.72)', color: 'rgba(243, 244, 246, 0.92)', fontWeight: 600 }
            : row.rank === 3
            ? { ...baseStyle, backgroundColor: 'rgba(17, 24, 39, 0.48)', color: 'rgba(229, 231, 235, 0.85)', fontWeight: 600 }
            : baseStyle;
        return (
          <Space size={8}>
            <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              {row.rank === 1 && (
                <Crown
                  size={12}
                  color='#d97706'
                  fill='#fbbf24'
                  style={{
                    position: 'absolute',
                    top: -7,
                    left: -5,
                    transform: 'rotate(-20deg)',
                    pointerEvents: 'none',
                    zIndex: 1,
                  }}
                />
              )}
              <Tag
                size='small'
                color='grey'
                type={row.rank <= 3 ? 'solid' : 'light'}
                style={rankStyle}
              >
                #{row.rank}
              </Tag>
            </span>
            <Text strong>{v || '-'}</Text>
          </Space>
        );
      },
    },
    {
      title: '渠道模型名',
      dataIndex: 'matched_models',
      render: (list) => {
        if (!Array.isArray(list) || list.length === 0) {
          return <Text type='tertiary'>未匹配</Text>;
        }
        const first = list[0];
        const extra = list.length - 1;
        const popoverContent = (
          <div style={{ padding: '4px 2px', maxWidth: 360 }}>
            <div style={{ fontSize: 12, color: 'var(--semi-color-text-2)', marginBottom: 6 }}>
              已匹配 {list.length} 个渠道模型：
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {list.map((m) => (
                <Tag key={m} color='green' type='light' style={{ alignSelf: 'flex-start' }}>
                  {m}
                </Tag>
              ))}
            </div>
          </div>
        );
        return (
          <Popover content={popoverContent} trigger='hover' position='top'>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
              <Tag color='green' type='light'>
                {first}
              </Tag>
              {extra > 0 && (
                <Tag color='teal' type='solid'>
                  +{extra}
                </Tag>
              )}
            </div>
          </Popover>
        );
      },
    },
    {
      title: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Brain size={14} /> 综合智力
        </span>
      ),
      dataIndex: 'intelligence_score',
      render: (v) => Number(v || 0).toFixed(1),
    },
    {
      title: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Code2 size={14} /> 代码分
        </span>
      ),
      dataIndex: 'coding_score',
      render: (v) => Number(v || 0).toFixed(1),
    },
    {
      title: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Bot size={14} /> Agent分
        </span>
      ),
      dataIndex: 'agentic_score',
      render: (v) => Number(v || 0).toFixed(1),
    },
    {
      title: '操作',
      dataIndex: 'id',
      render: (id, row) => (
        <Space>
          <Button
            size='small'
            type='tertiary'
            onClick={() => {
              setManualForm({
                model_name: row.matched_models?.[0] || row.primary_model_name,
                intelligence_score: row.intelligence_score || 0,
                coding_score: row.coding_score || 0,
                agentic_score: row.agentic_score || 0,
                output_speed: 0,
                manual_locked: true,
              });
              setManualModalOpen(true);
            }}
          >
            改分
          </Button>
          <Button
            size='small'
            type='danger'
            theme='light'
            onClick={() => handleDeleteModel(id)}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ];

  const logColumns = [
    {
      title: '时间',
      dataIndex: 'time',
      width: 180,
      render: (v) => formatTime(v),
    },
    {
      title: '级别',
      dataIndex: 'level',
      width: 90,
      render: (v) => (
        <Tag color={v === 'error' ? 'red' : v === 'warn' ? 'orange' : 'green'}>
          {v}
        </Tag>
      ),
    },
    { title: '消息', dataIndex: 'message' },
  ];

  return (
    <Spin spinning={loading} size='large'>
      <style>{DRAG_TAG_RGB_CSS}</style>
      <Card style={{ marginTop: '10px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <Space size='medium' wrap>
            <Title heading={5} style={{ margin: 0 }}>
              智能路由
            </Title>
            <Switch
              checked={inputs['intelligence_setting.enabled']}
              onChange={handleToggleEnabled}
            />
            <Tooltip
              content={
                !status?.last_sync_time
                  ? '尚未同步过榜单'
                  : status?.last_sync_ok
                  ? status?.last_sync_msg || '上次同步成功'
                  : status?.last_sync_msg || '上次同步失败，可查看同步日志'
              }
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  cursor: 'default',
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    display: 'inline-block',
                    backgroundColor: !status?.last_sync_time
                      ? '#9ca3af'
                      : status?.last_sync_ok
                      ? '#22c55e'
                      : '#ef4444',
                  }}
                />
                <Text type='tertiary' size='small'>
                  {status?.release_date ? `期号 ${status.release_date} · ` : ''}
                  上次同步：{formatTime(status?.last_sync_time)}
                </Text>
              </span>
            </Tooltip>
          </Space>
          <Space>
            <Button theme='solid' loading={syncing} onClick={handleSyncNow}>
              立即同步
            </Button>
            <Button type='tertiary' onClick={() => setSettingsOpen(true)}>
              设置
            </Button>
          </Space>
        </div>

        <Divider margin='16px' />

        <Space size='medium' align='center' style={{ marginBottom: 10 }}>
          <Title heading={6} style={{ margin: 0 }}>
            当前标签
          </Title>
          <Button
            size='small'
            type='tertiary'
            icon={<Plus size={14} />}
            onClick={() => {
              setTagEditForm({
                isAdd: true,
                oldTag: '',
                tag: '',
                metric: 'intelligence',
                creator: '',
              });
              setTagEditOpen(true);
            }}
          >
            添加标签
          </Button>
        </Space>
        <Table
          size='small'
          pagination={false}
          rowKey='tag'
          columns={tagColumns}
          dataSource={status?.tags || []}
          empty={<Text type='tertiary'>暂无标签数据</Text>}
        />

        <div style={{ marginTop: 20 }}>
          <Tabs
            type='line'
            tabBarExtraContent={
              <Button
                size='small'
                type='tertiary'
                icon={<Plus size={14} />}
                onClick={() => {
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
              >
                添加评分
              </Button>
            }
          >
            <TabPane
              tab={`模型排行 (${filteredRankedModels.length})`}
              itemKey='models'
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  marginBottom: 10,
                  flexWrap: 'wrap',
                }}
              >
                <Input
                  showClear
                  placeholder='搜索榜单名或渠道模型名...'
                  style={{ width: 260 }}
                  value={modelSearch}
                  onChange={(v) => setModelSearch(v)}
                />
                <Space size={6}>
                  <Switch
                    size='small'
                    checked={onlyMatched}
                    onChange={(v) => setOnlyMatched(v)}
                  />
                  <Text size='small'>仅看已匹配</Text>
                </Space>
              </div>
              <Table
                size='small'
                pagination={{
                  pageSize: modelPageSize,
                  showSizeChanger: true,
                  pageSizeOpts: [10, 20, 50, 100],
                  onPageSizeChange: (size) => setModelPageSize(size),
                }}
                rowKey='key'
                columns={modelColumns}
                dataSource={filteredRankedModels}
                empty={
                  <Text type='tertiary'>
                    {modelSearch || onlyMatched
                      ? '没有符合筛选条件的模型'
                      : '还没有评分数据，点右上角「立即同步」拉取最新榜单'}
                  </Text>
                }
              />
            </TabPane>
            <TabPane
              tab={`同步日志 (${status?.logs?.length || 0})`}
              itemKey='logs'
            >
              <Table
                size='small'
                pagination={{ pageSize: 10 }}
                rowKey={(r) => `${r.time}-${r.message}`}
                columns={logColumns}
                dataSource={status?.logs || []}
                empty={<Text type='tertiary'>暂无同步日志</Text>}
              />
            </TabPane>
          </Tabs>
        </div>
      </Card>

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
                value={inputs['intelligence_setting.source']}
                onChange={(v) =>
                  setInputs((prev) => ({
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
                value={inputs['intelligence_setting.api_url']}
                onChange={(v) =>
                  setInputs((prev) => ({
                    ...prev,
                    'intelligence_setting.api_url': v,
                  }))
                }
              />
            </Col>
          </Row>

          {inputs['intelligence_setting.source'] === 'artificialanalysis' && (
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
                value={inputs['intelligence_setting.api_key']}
                onChange={(v) =>
                  setInputs((prev) => ({
                    ...prev,
                    'intelligence_setting.api_key': v,
                  }))
                }
              />
            </div>
          )}

          <div style={{ width: '100%' }}>
            <Text strong>标签规则</Text>
            <Input
              style={{ marginTop: 6 }}
              value={inputs['intelligence_setting.tags']}
              onChange={(v) =>
                setInputs((prev) => ({
                  ...prev,
                  'intelligence_setting.tags': v,
                }))
              }
            />
            <Text
              type='tertiary'
              size='small'
              style={{ display: 'block', marginTop: 4 }}
            >
              写法：标签名:维度，逗号隔开。维度支持 intelligence（综合）、coding（代码）、agentic（智能体）
            </Text>
          </div>

          <div style={{ width: '100%' }}>
            <Text strong>模型版本排除词</Text>
            <Input
              style={{ marginTop: 6 }}
              value={inputs['intelligence_setting.exclude_keywords']}
              onChange={(v) =>
                setInputs((prev) => ({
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
                value={inputs['intelligence_setting.sync_interval_hours']}
                onChange={(v) =>
                  setInputs((prev) => ({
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
                value={inputs['intelligence_setting.max_fallback_models']}
                onChange={(v) =>
                  setInputs((prev) => ({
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
                value={inputs['intelligence_setting.max_display_candidates']}
                onChange={(v) =>
                  setInputs((prev) => ({
                    ...prev,
                    'intelligence_setting.max_display_candidates': v || 8,
                  }))
                }
              />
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
                  checked={inputs['intelligence_setting.allow_fallback']}
                  onChange={(v) =>
                    setInputs((prev) => ({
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
                checked={inputs['intelligence_setting.prefer_search']}
                onChange={(v) =>
                  setInputs((prev) => ({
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
        </Space>
      </Modal>

      <Modal
        title={tagEditForm.isAdd ? '添加标签' : `编辑标签：${tagEditForm.oldTag}`}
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
                onClick={() => handleDeleteTag(tagEditForm.oldTag)}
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
                保存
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
            />
          </div>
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
        </Space>
      </Modal>
    </Spin>
  );
};

export default IntelligenceSetting;
