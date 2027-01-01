import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Modal, Popover, Tooltip } from '@douyinfe/semi-ui';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Bot,
  Brain,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Crown,
  GripVertical,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import './RefFlowWorkbench.css';

const SORT_OPTS = [
  {
    value: 'intelligence',
    text: '综合 (intelligence)',
    label: (
      <span className='rf-dd-opt-in'>
        <Brain size={13} />
        综合 (intelligence)
      </span>
    ),
  },
  {
    value: 'coding',
    text: '代码 (coding)',
    label: (
      <span className='rf-dd-opt-in'>
        <Code2 size={13} />
        代码 (coding)
      </span>
    ),
  },
  {
    value: 'agentic',
    text: '智能体 (agentic)',
    label: (
      <span className='rf-dd-opt-in'>
        <Bot size={13} />
        智能体 (agentic)
      </span>
    ),
  },
];

const SORT_LABEL = {
  intelligence: '综合',
  coding: '代码',
  agentic: '智能体',
};

const SPILL_PRESETS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20];

const parseCreatorList = (raw) =>
  String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const normalizeCreatorsKey = (arr) =>
  Array.from(new Set(arr.map((s) => String(s || '').trim()).filter(Boolean)))
    .map((s) => s.toLowerCase())
    .sort()
    .join(',');

// 判断两个顺序数组是否完全一致（用于避免无意义的草稿更新）
const isSameOrder = (a, b) => {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
};

// 把 model 插回它在 anchorSeq（上一次的视觉顺序）里的相对位置：
// 优先紧跟在前一个仍存在的模型后面，其次插在后一个仍存在的模型前面，
// 锚点完全缺失时（全新模型）才追加到末尾。
const insertByAnchor = (list, model, anchorSeq) => {
  if (list.includes(model)) return list;
  const anchorIdx = Array.isArray(anchorSeq) ? anchorSeq.indexOf(model) : -1;
  if (anchorIdx >= 0) {
    for (let i = anchorIdx - 1; i >= 0; i--) {
      const pos = list.indexOf(anchorSeq[i]);
      if (pos >= 0) {
        list.splice(pos + 1, 0, model);
        return list;
      }
    }
    for (let i = anchorIdx + 1; i < anchorSeq.length; i++) {
      const pos = list.indexOf(anchorSeq[i]);
      if (pos >= 0) {
        list.splice(pos, 0, model);
        return list;
      }
    }
  }
  list.push(model);
  return list;
};

const renderMetricIcon = (metric, size = 13) => {
  if (metric === 'coding') return <Code2 size={size} />;
  if (metric === 'agentic') return <Bot size={size} />;
  return <Brain size={size} />;
};

const inferVendor = (modelName, vendorMap) => {
  if (!modelName) return '';
  if (vendorMap && vendorMap.has(modelName)) return vendorMap.get(modelName);
  const s = String(modelName).toLowerCase();
  if (s.includes('claude')) return 'Anthropic';
  if (s.includes('gpt') || /^o[134](-|$)/.test(s)) return 'OpenAI';
  if (s.includes('gemini') || s.includes('gemma')) return 'Google';
  if (s.includes('deepseek')) return 'DeepSeek';
  if (s.includes('grok')) return 'xAI';
  if (s.includes('qwen')) return 'Alibaba';
  if (s.includes('glm') || s.includes('chatglm')) return 'Zhipu';
  if (s.includes('llama')) return 'Meta';
  if (s.includes('mistral') || s.includes('codestral')) return 'Mistral';
  if (s.includes('doubao') || s.includes('seed')) return 'ByteDance';
  if (s.includes('kimi') || s.includes('moonshot')) return 'Moonshot';
  if (s.includes('minimax')) return 'MiniMax';
  if (s.includes('ernie')) return 'Baidu';
  if (s.includes('hunyuan')) return 'Tencent';
  return '';
};

const formatSyncTime = (ts) => {
  if (!ts) return '未同步';
  const nowSec = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, nowSec - Number(ts));
  if (diff < 60) return '刚刚同步';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前同步`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前同步`;
  return `${Math.floor(diff / 86400)} 天前同步`;
};

const formatFullTime = (ts) => {
  if (!ts) return '—';
  try {
    return new Date(ts * 1000).toLocaleString();
  } catch {
    return String(ts);
  }
};

/* ---------- Custom Dropdown ---------- */
const FlowDropdown = ({
  options = [],
  value,
  multi = false,
  placeholder = '—',
  emptyText = '全部厂商',
  foot,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const selectedArr = useMemo(() => {
    if (!multi) return [];
    return Array.isArray(value) ? value : [];
  }, [multi, value]);

  const selectedSet = useMemo(() => new Set(selectedArr), [selectedArr]);

  const displayText = useMemo(() => {
    if (multi) {
      if (selectedArr.length === 0) return emptyText;
      if (options.length > 0 && selectedArr.length >= options.length) {
        return `全选 (${selectedArr.length})`;
      }
      if (selectedArr.length <= 2) return selectedArr.join('、');
      return `${selectedArr.slice(0, 2).join('、')} 等 ${selectedArr.length} 家`;
    }
    const hit = options.find((o) => String(o.value) === String(value));
    return hit ? hit.text || hit.label : placeholder;
  }, [multi, selectedArr, options, value, emptyText, placeholder]);

  const handleSelect = (optValue) => {
    if (multi) {
      const next = new Set(selectedSet);
      if (next.has(optValue)) next.delete(optValue);
      else next.add(optValue);
      onChange(Array.from(next));
    } else {
      onChange(optValue);
      setOpen(false);
    }
  };

  return (
    <div ref={ref} className={`rf-dd${open ? ' open' : ''}`}>
      <button
        type='button'
        className='rf-dd-btn'
        onClick={() => setOpen((v) => !v)}
      >
        <span className='rf-dd-text'>{displayText}</span>
        <ChevronDown size={13} className='rf-dd-chev' />
      </button>
      {open && (
        <div className='rf-dd-menu'>
          {options.length === 0 ? (
            <div className='rf-dd-foot' style={{ marginTop: 0, borderTop: 0 }}>
              暂无可选项
            </div>
          ) : (
            options.map((opt) => {
              const on = multi
                ? selectedSet.has(opt.value)
                : String(value) === String(opt.value);
              return (
                <button
                  key={opt.value}
                  type='button'
                  className={`rf-dd-opt${on ? ' on' : ''}`}
                  onClick={() => handleSelect(opt.value)}
                >
                  <span className='rf-tick'>
                    <Check size={9} strokeWidth={2.5} />
                  </span>
                  <span className='rf-dd-opt-t'>{opt.label}</span>
                  {opt.hint ? (
                    <span className='rf-dd-opt-h'>{opt.hint}</span>
                  ) : null}
                </button>
              );
            })
          )}
          {multi && selectedArr.length > 0 && (
            <button
              type='button'
              className='rf-dd-opt rf-dd-reset'
              onClick={() => onChange([])}
            >
              <span className='rf-dd-opt-t'>恢复全部厂商</span>
            </button>
          )}
          {foot && <div className='rf-dd-foot'>{foot}</div>}
        </div>
      )}
    </div>
  );
};

/* ---------- Candidate Row ---------- */

// 模型名 Tooltip：第一行模型全名，下面逐行展示绑定渠道（#渠道ID 渠道名称）
const renderModelTip = (item) => {
  const channels = Array.isArray(item?.channels) ? item.channels : [];
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        maxWidth: 320,
        lineHeight: 1.5,
      }}
    >
      <span style={{ fontWeight: 600, wordBreak: 'break-all' }}>
        {item.model_name}
      </span>
      {channels.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {channels.map((ch, i) => (
            <span
              key={`${ch.id ?? ''}-${ch.name}-${ch.type ?? ''}-${i}`}
              style={{ fontSize: 12, opacity: 0.8, wordBreak: 'break-all' }}
            >
              {ch.id != null ? `#${ch.id} ` : ''}
              {ch.name}
            </span>
          ))}
        </div>
      ) : (
        <span style={{ fontSize: 12, opacity: 0.6 }}>未绑定启用渠道</span>
      )}
    </div>
  );
};

// 读取模型绑定的启用渠道：优先 status.model_channels，回退到 candidate_items[].channels
const getModelChannels = (modelName, modelChannels, fallbackMap) => {
  const direct = modelChannels ? modelChannels[modelName] : null;
  if (Array.isArray(direct) && direct.length > 0) return direct;
  const fb = fallbackMap ? fallbackMap.get(modelName) : null;
  return Array.isArray(fb) ? fb : [];
};

const SortableCandidateRow = ({
  item,
  index,
  vendor,
  showVendor,
  role,
  dragDisabled,
  toggling,
  onToggle,
  onMoveByKey,
  registerAnchor,
}) => {
  const isDisabled = Boolean(item.disabled);
  const noDrag = dragDisabled || isDisabled;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.model_name, disabled: noDrag });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition: isDragging ? undefined : transition,
  };

  const handleTitle = isDisabled
    ? '已禁用 · 点击右侧开关可重新开启'
    : dragDisabled
    ? '清空搜索与筛选后可排序'
    : '拖拽或 Alt+↑↓ 排序';

  return (
    <div
      ref={setNodeRef}
      style={style}
      tabIndex={0}
      className={`rf-row is-${role}${isDragging ? ' is-dragging' : ''}`}
      onKeyDown={(e) => {
        if (noDrag || !e.altKey) return;
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          onMoveByKey(item.model_name, e.key === 'ArrowUp' ? -1 : 1);
        }
      }}
    >
      {!isDisabled && (
        <span
          className={`rf-row-anchor${role === 'primary' ? ' is-primary' : ''}`}
          ref={(el) => registerAnchor(item.model_name, el)}
        />
      )}
      <span
        className={`rf-handle${noDrag ? ' is-disabled' : ''}`}
        title={handleTitle}
        {...(noDrag ? {} : attributes)}
        {...(noDrag ? {} : listeners)}
      >
        <GripVertical size={13} />
      </span>
      <span className='rf-idx'>
        {isDisabled ? '—' : String(index + 1).padStart(2, '0')}
      </span>
      <div className='rf-row-main'>
        <Tooltip content={renderModelTip(item)}>
          <span className='rf-row-name'>{item.model_name}</span>
        </Tooltip>
        {showVendor && vendor ? (
          <span className='rf-row-vendor'>{vendor}</span>
        ) : null}
      </div>
      <div className='rf-row-tail'>
        <span className='rf-row-score' title='当前维度分数'>
          {Number(item.score || 0).toFixed(1)}
        </span>
        {isDisabled ? (
          <span className='rf-badge disabled'>已禁用</span>
        ) : role === 'primary' ? (
          <span className='rf-badge primary'>首选</span>
        ) : role === 'fallback' ? (
          <span className='rf-badge fallback'>顺延</span>
        ) : (
          <Tooltip content='已开启，但超出顺延上限，当前不参与路由'>
            <span className='rf-badge standby'>备用</span>
          </Tooltip>
        )}
        {isDisabled ? (
          <button
            type='button'
            className='rf-switch'
            disabled={toggling}
            title={toggling ? '提交中…' : '已禁用 · 点击开启'}
            aria-label={`启用 ${item.model_name}`}
            onClick={(e) => {
              e.stopPropagation();
              if (toggling) return;
              // 先释放焦点：否则浏览器为了“追焦点”会把列表/页面滚动条拽回去
              e.currentTarget.blur();
              onToggle(item.model_name, false);
            }}
          />
        ) : (
          <button
            type='button'
            className='rf-switch on'
            disabled={toggling}
            title={toggling ? '提交中…' : '已开启 · 点击禁用'}
            aria-label={`禁用 ${item.model_name}`}
            onClick={(e) => {
              e.stopPropagation();
              if (toggling) return;
              // 先释放焦点：否则浏览器为了“追焦点”会把列表/页面滚动条拽回去
              e.currentTarget.blur();
              onToggle(item.model_name, true);
            }}
          />
        )}
      </div>
    </div>
  );
};

/* ---------- Main Workbench ---------- */
const RefFlowWorkbench = ({
  status,
  globalEnabled,
  globalLimit,
  allowFallback,
  syncing,
  saving,
  tagList,
  selectedTag,
  onSelectTag,
  onToggleGlobal,
  onSyncNow,
  onOpenSettings,
  onOpenAddTag,
  onOpenEditTag,
  onRenameTag,
  onDeleteTag,
  onSaveRuleDraft,
  onResetOrder,
  onToggleModelDisabled,
  onEnableAllModels,
  togglingModels,
  filteredRankedModels,
  modelSearch,
  onModelSearchChange,
  onlyMatched,
  onOnlyMatchedChange,
  modelPageSize,
  onModelPageSizeChange,
  onOpenManualAdd,
  onOpenEditScore,
  onDeleteModel,
}) => {
  const [view, setView] = useState('route');
  const [queueSearch, setQueueSearch] = useState('');
  const [queueFilter, setQueueFilter] = useState('all');
  const [copied, setCopied] = useState(false);
  const [boardPage, setBoardPage] = useState(1);
  const [editingTagName, setEditingTagName] = useState(false);
  const [tagNameDraft, setTagNameDraft] = useState('');
  const [renamingTag, setRenamingTag] = useState(false);

  const [draft, setDraft] = useState(null);
  const [paths, setPaths] = useState({ left: null, right: [], flight: null });

  const workbenchRef = useRef(null);
  const renameInputRef = useRef(null);
  const cancelEditRef = useRef(false);
  const renamingRef = useRef(false);
  const svgRef = useRef(null);
  const listScrollRef = useRef(null);
  const tagScrollRef = useRef(null);
  const activeLabelRef = useRef(null);
  const anchorLeftRef = useRef(null);
  const anchorRightRef = useRef(null);
  const rowAnchorsRef = useRef(new Map());

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const activeTagObj = useMemo(
    () => tagList.find((t) => t.tag === selectedTag) || tagList[0] || null,
    [tagList, selectedTag]
  );

  const vendorMap = useMemo(() => {
    const m = new Map();
    (status?.models || []).forEach((it) => {
      if (it?.model_name && it?.creator) {
        m.set(it.model_name, it.creator);
      }
    });
    return m;
  }, [status?.models]);

  // candidate_items[].channels 兜底：status.model_channels 缺失时仍能显示渠道
  const candidateChannels = useMemo(() => {
    const m = new Map();
    (status?.tags || []).forEach((t) => {
      const items = Array.isArray(t?.candidate_items) ? t.candidate_items : [];
      items.forEach((it) => {
        if (!it?.model_name || m.has(it.model_name)) return;
        if (Array.isArray(it.channels) && it.channels.length > 0) {
          m.set(it.model_name, it.channels);
        }
      });
    });
    return m;
  }, [status?.tags]);

  const rawItems = useMemo(() => {
    if (!activeTagObj) return [];
    if (Array.isArray(activeTagObj.candidate_items)) {
      return activeTagObj.candidate_items;
    }
    return (activeTagObj.candidates || []).map((name) => ({
      model_name: name,
      score: 0,
      disabled: false,
    }));
  }, [activeTagObj]);

  const baseSnapshot = useMemo(() => {
    if (!activeTagObj) return null;
    const activeNames = rawItems
      .filter((it) => !it.disabled)
      .map((it) => it.model_name);
    const hasCustomOrder =
      Array.isArray(activeTagObj.custom_order) &&
      activeTagObj.custom_order.length > 0;
    return {
      tag: activeTagObj.tag,
      metric: activeTagObj.metric || 'intelligence',
      max_candidates: Number(activeTagObj.max_candidates || 0),
      creators: parseCreatorList(activeTagObj.creator),
      manualSort: hasCustomOrder,
      // 仅在真正拖拽/键盘调序后为 true，用于判断是否要把 order 写进 custom_order
      reordered: false,
      order: activeNames,
    };
  }, [activeTagObj, rawItems]);

  const baseKey = baseSnapshot ? JSON.stringify(baseSnapshot) : '';
  const prevTagRef = useRef(null);
  const prevManualRef = useRef(null);
  // 上一次渲染的视觉行顺序（仅保留仍存在的模型）与禁用集合，
  // 用于把「重新启用」的模型锚回它原来的位置，而不是扔到列表末尾。
  const prevRowTagRef = useRef(null);
  const prevRowOrderRef = useRef([]);
  const prevDisabledRef = useRef(new Set());
  // 上一次服务端返回的启用项顺序（用于判断服务端相对次序是否真的变了）
  const prevBaseOrderRef = useRef([]);

  // 「需要重排视觉槽位」的显式请求。默认视觉顺序严格保持上一次的槽位（见 combinedItems），
  // 只有拖拽（localSort）、恢复自动、切换标签、服务端相对次序变化才会递增这个 epoch。
  const [resortEpoch, setResortEpoch] = useState(0);
  const resortAppliedRef = useRef(0);
  const requestResort = useCallback(() => {
    setResortEpoch((n) => n + 1);
  }, []);
  useEffect(() => {
    resortAppliedRef.current = resortEpoch;
  }, [resortEpoch]);

  // 开关切换期间锁住滚动位置：记录点击前的 scrollTop，在随后的渲染帧里还原，
  // 避免焦点/行重排把列表和页面滚动条拽回顶部。只在开关点击后短暂生效，
  // 用户一旦自己滚动（滚轮/触摸）立即让出。
  const scrollLockRef = useRef(null);
  const releaseScrollLock = useCallback(() => {
    const lock = scrollLockRef.current;
    if (!lock) return;
    if (lock.rafId) cancelAnimationFrame(lock.rafId);
    if (lock.timerId) clearTimeout(lock.timerId);
    if (lock.detach) lock.detach();
    scrollLockRef.current = null;
  }, []);
  const guardListScroll = useCallback(
    (frames, releaseAfter) => {
      const lock = scrollLockRef.current;
      if (!lock) return;
      if (lock.rafId) cancelAnimationFrame(lock.rafId);
      const step = (left) => {
        const cur = scrollLockRef.current;
        if (!cur) return;
        cur.rafId = 0;
        const el = listScrollRef.current;
        if (el && Math.abs(el.scrollTop - cur.top) > 0.5) {
          el.scrollTop = cur.top;
        }
        if (cur.winTop !== null && Math.abs(window.scrollY - cur.winTop) > 0.5) {
          window.scrollTo(window.scrollX, cur.winTop);
        }
        if (left > 0) {
          cur.rafId = requestAnimationFrame(() => step(left - 1));
        } else if (releaseAfter) {
          releaseScrollLock();
        }
      };
      lock.rafId = requestAnimationFrame(() => step(frames));
    },
    [releaseScrollLock]
  );
  const beginScrollLock = useCallback(() => {
    const el = listScrollRef.current;
    if (!el) return;
    releaseScrollLock();
    const lock = {
      top: el.scrollTop,
      winTop: typeof window !== 'undefined' ? window.scrollY : null,
      rafId: 0,
      timerId: 0,
      detach: null,
    };
    // 用户主动滚动（滚轮/触摸）立刻放手，绝不与用户抢滚动条
    const giveUp = () => releaseScrollLock();
    el.addEventListener('wheel', giveUp, { passive: true });
    el.addEventListener('touchmove', giveUp, { passive: true });
    lock.detach = () => {
      el.removeEventListener('wheel', giveUp);
      el.removeEventListener('touchmove', giveUp);
    };
    // 兜底：即使父组件异步刷新再慢，也不会超过 3 秒一直握着滚动条
    lock.timerId = setTimeout(() => releaseScrollLock(), 3000);
    scrollLockRef.current = lock;
    guardListScroll(3, false);
  }, [releaseScrollLock, guardListScroll]);
  useEffect(() => () => releaseScrollLock(), [releaseScrollLock]);

  useEffect(() => {
    if (!baseSnapshot) {
      prevTagRef.current = null;
      prevManualRef.current = null;
      prevBaseOrderRef.current = [];
      setDraft(null);
      return;
    }
    const tagChanged = prevTagRef.current !== baseSnapshot.tag;
    const manualReset =
      prevManualRef.current === true && baseSnapshot.manualSort === false;
    prevTagRef.current = baseSnapshot.tag;
    prevManualRef.current = baseSnapshot.manualSort;

    // 服务端顺序变化是否值得重排视觉槽位：
    // · 启用/禁用只是让某个模型进出榜单，其余模型的相对次序不变 → 不重排（行不许飞走）
    // · 分数刷新 / 换指标 / 榜单同步带来新的候选模型或相对次序变化 → 重排
    const baseOrder = baseSnapshot.order;
    const prevBaseOrder = prevBaseOrderRef.current;
    prevBaseOrderRef.current = baseOrder;
    const baseOrderSet = new Set(baseOrder);
    const prevBaseOrderSet = new Set(prevBaseOrder);
    const relativeChanged =
      !tagChanged &&
      !isSameOrder(
        prevBaseOrder.filter((m) => baseOrderSet.has(m)),
        baseOrder.filter((m) => prevBaseOrderSet.has(m))
      );
    const hasNewCandidate = baseOrder.some(
      (m) => !prevBaseOrderSet.has(m) && !prevDisabledRef.current.has(m)
    );
    if (tagChanged || manualReset || relativeChanged || hasNewCandidate) {
      requestResort();
    }

    setDraft((prev) => {
      // 切换标签 / 服务端清掉手动顺序：整体重置
      if (
        tagChanged ||
        manualReset ||
        (prev && prev.tag !== baseSnapshot.tag)
      ) {
        return { ...baseSnapshot };
      }
      const serverOrder = baseSnapshot.order;
      const anchorSeq =
        prevRowTagRef.current === baseSnapshot.tag
          ? prevRowOrderRef.current
          : [];

      // 自动模式且没有本地未保存的拖拽（例如只是点了启用/禁用开关）：
      // 直接跟随服务端顺序——后端已按分数把重新启用的模型排回它该在的位置，
      // 绝不能在这里把它 push 到末尾。
      if (!prev?.localSort && !baseSnapshot.manualSort) {
        if (prev && isSameOrder(prev.order, serverOrder)) return prev;
        return { ...baseSnapshot };
      }

      if (prev?.localSort) {
        // 本地拖拽优先：保留本地顺序，重新出现的模型按上一次视觉位置插回原位
        const latestSet = new Set(serverOrder);
        const nextOrder = prev.order.filter((m) => latestSet.has(m));
        const seen = new Set(nextOrder);
        serverOrder.forEach((m) => {
          if (seen.has(m)) return;
          insertByAnchor(nextOrder, m, anchorSeq);
          seen.add(m);
        });
        return isSameOrder(prev.order, nextOrder)
          ? prev
          : { ...prev, order: nextOrder };
      }

      // 手动顺序（服务端有 custom_order）且没有本地拖拽：以服务端顺序为准，
      // 但把「刚被重新启用」的模型按上一次视觉位置挪回原位——后端 custom_order
      // 里可能已经不含它，会把它排到末尾。
      const nextOrder = serverOrder.slice();
      const reEnabled = serverOrder.filter((m) =>
        prevDisabledRef.current.has(m)
      );
      if (reEnabled.length > 0) {
        reEnabled.forEach((m) => {
          const at = nextOrder.indexOf(m);
          if (at >= 0) nextOrder.splice(at, 1);
          insertByAnchor(nextOrder, m, anchorSeq);
        });
      }
      const nextDraft = prev || { ...baseSnapshot };
      return isSameOrder(nextDraft.order, nextOrder)
        ? nextDraft
        : { ...nextDraft, order: nextOrder };
    });
  }, [activeTagObj?.tag, baseKey, requestResort]);

  const effectiveDraft = draft || baseSnapshot;

  const isDirty = useMemo(() => {
    if (!draft || !baseSnapshot || draft.tag !== baseSnapshot.tag) return false;
    if (draft.metric !== baseSnapshot.metric) return true;
    if (Number(draft.max_candidates) !== Number(baseSnapshot.max_candidates)) {
      return true;
    }
    if (
      normalizeCreatorsKey(draft.creators) !==
      normalizeCreatorsKey(baseSnapshot.creators)
    ) {
      return true;
    }
    if (draft.order.length !== baseSnapshot.order.length) return true;
    for (let i = 0; i < draft.order.length; i++) {
      if (draft.order[i] !== baseSnapshot.order[i]) return true;
    }
    return false;
  }, [draft, baseSnapshot]);

  const orderedActiveItems = useMemo(() => {
    const activeMap = new Map();
    rawItems
      .filter((it) => !it.disabled)
      .forEach((it) => activeMap.set(it.model_name, it));

    const orderList = effectiveDraft?.order || [];
    const seen = new Set();
    const res = [];
    orderList.forEach((name) => {
      if (activeMap.has(name) && !seen.has(name)) {
        res.push(activeMap.get(name));
        seen.add(name);
      }
    });
    activeMap.forEach((it, name) => {
      if (!seen.has(name)) res.push(it);
    });
    return res;
  }, [rawItems, effectiveDraft?.order]);

  // 候选队列展示顺序：
  // 默认**严格保持上一次的视觉槽位 seq**——启用/禁用切换时任何行都不移动，
  // 刚被启用的模型就在它原来的槽位里「原地变绿」，不会飞回列表顶部。
  // 只有显式重排（resortEpoch：切换标签 / 恢复自动 / 服务端相对次序变化）
  // 或用户本地拖拽（localSort）时，才按 effectiveDraft.order 重排启用槽位。
  const combinedItems = useMemo(() => {
    const byName = new Map();
    rawItems.forEach((it) => {
      if (it?.model_name && !byName.has(it.model_name)) {
        byName.set(it.model_name, it);
      }
    });
    const activeNames = orderedActiveItems.map((it) => it.model_name);

    // 上一次渲染的行顺序（仅保留仍存在的模型）作为槽位锚点
    const prevSeq =
      prevRowTagRef.current === (activeTagObj?.tag || null)
        ? prevRowOrderRef.current
        : [];
    const seq = [];
    const seen = new Set();
    prevSeq.forEach((n) => {
      if (byName.has(n) && !seen.has(n)) {
        seq.push(n);
        seen.add(n);
      }
    });
    byName.forEach((_, name) => {
      if (!seen.has(name)) {
        seq.push(name);
        seen.add(name);
      }
    });

    const shouldResort =
      prevSeq.length === 0 ||
      Boolean(effectiveDraft?.localSort) ||
      resortEpoch !== resortAppliedRef.current;

    // 原地槽位：seq 一行不动
    if (!shouldResort) {
      return seq.map((n) => byName.get(n)).filter(Boolean);
    }

    // 需要重排：启用项只占用「启用槽位」，槽位内相对顺序由 effectiveDraft.order 决定，
    // 禁用项仍留在自己的槽位上。
    const activeNameSet = new Set(activeNames);
    const order = seq.slice();
    const activeSlots = [];
    seq.forEach((n, i) => {
      if (activeNameSet.has(n)) activeSlots.push(i);
    });
    activeSlots.forEach((slot, i) => {
      if (i < activeNames.length) order[slot] = activeNames[i];
    });

    return order.map((n) => byName.get(n)).filter(Boolean);
  }, [
    rawItems,
    orderedActiveItems,
    activeTagObj?.tag,
    effectiveDraft?.localSort,
    resortEpoch,
  ]);

  // 行顺序落定（combinedItems 变化）后，还原一次被开关点击锁定住的滚动位置，
  // 再守两帧就放开锁——保证只影响这一次开关切换，不干扰用户平时手动滚动。
  useLayoutEffect(() => {
    const lock = scrollLockRef.current;
    if (!lock) return;
    const el = listScrollRef.current;
    if (el && Math.abs(el.scrollTop - lock.top) > 0.5) {
      el.scrollTop = lock.top;
    }
    if (
      lock.winTop !== null &&
      typeof window !== 'undefined' &&
      Math.abs(window.scrollY - lock.winTop) > 0.5
    ) {
      window.scrollTo(window.scrollX, lock.winTop);
    }
    guardListScroll(2, true);
  }, [combinedItems, guardListScroll]);

  useEffect(() => {
    prevRowTagRef.current = activeTagObj?.tag || null;
    prevRowOrderRef.current = combinedItems.map((it) => it.model_name);
    prevDisabledRef.current = new Set(
      combinedItems.filter((it) => it.disabled).map((it) => it.model_name)
    );
  }, [combinedItems, activeTagObj?.tag]);

  const effectiveLimit = useMemo(() => {
    if (!allowFallback) return 1;
    const rawLimit = Number(effectiveDraft?.max_candidates || 0);
    return Math.max(1, rawLimit > 0 ? rawLimit : Number(globalLimit || 3));
  }, [allowFallback, effectiveDraft?.max_candidates, globalLimit]);

  const spillOptions = useMemo(() => {
    // 服务端/历史配置里可能存在非预设值，动态补入，避免下拉显示「—」
    const cur = Number(effectiveDraft?.max_candidates || 0);
    const nums =
      cur > 0 && !SPILL_PRESETS.includes(cur)
        ? [...SPILL_PRESETS, cur].sort((a, b) => a - b)
        : SPILL_PRESETS;
    return [
      { value: '0', label: `跟随全局 (${globalLimit})` },
      ...nums.map((n) => ({ value: String(n), label: `${n} 个` })),
    ];
  }, [globalLimit, effectiveDraft?.max_candidates]);

  const activeSet = useMemo(() => {
    const s = new Set();
    orderedActiveItems.slice(0, effectiveLimit).forEach((it) => {
      s.add(it.model_name);
    });
    return s;
  }, [orderedActiveItems, effectiveLimit]);

  const primaryModel = orderedActiveItems[0]?.model_name || '';

  const showRowVendor = useMemo(() => {
    const c = effectiveDraft?.creators || [];
    return c.length !== 1;
  }, [effectiveDraft?.creators]);

  const filteredCombinedItems = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return combinedItems.filter((it) => {
      if (queueFilter === 'disabled') {
        if (!it.disabled) return false;
      } else if (queueFilter === 'standby') {
        if (it.disabled || activeSet.has(it.model_name)) return false;
      } else if (queueFilter === 'active') {
        if (it.disabled || !activeSet.has(it.model_name)) return false;
      }
      if (!q) return true;
      const v = inferVendor(it.model_name, vendorMap).toLowerCase();
      return it.model_name.toLowerCase().includes(q) || v.includes(q);
    });
  }, [combinedItems, queueSearch, vendorMap, queueFilter, activeSet]);

  const activeIndexMap = useMemo(() => {
    const m = new Map();
    orderedActiveItems.forEach((it, i) => {
      m.set(it.model_name, i);
    });
    return m;
  }, [orderedActiveItems]);

  const vendorOptions = useMemo(
    () => (status?.creators || []).map((c) => ({ value: c, label: c })),
    [status?.creators]
  );

  const isSearchingQueue = Boolean(queueSearch.trim());

  // 搜索或筛选状态下不允许拖拽调序
  const noDrag = isSearchingQueue || queueFilter !== 'all';

  const disabledQueueItems = useMemo(
    () => combinedItems.filter((it) => it.disabled),
    [combinedItems]
  );

  const queueFilterOptions = useMemo(() => {
    const activeN = combinedItems.filter(
      (it) => !it.disabled && activeSet.has(it.model_name)
    ).length;
    const disabledN = disabledQueueItems.length;
    const standbyN = combinedItems.length - activeN - disabledN;
    return [
      { value: 'all', label: '全部', count: combinedItems.length },
      { value: 'active', label: '生效中', count: activeN },
      { value: 'disabled', label: '已禁用', count: disabledN },
      { value: 'standby', label: '备用', count: standbyN },
    ];
  }, [combinedItems, disabledQueueItems, activeSet]);

  const visibleCombinedItems = filteredCombinedItems;

  const registerAnchor = useCallback((name, el) => {
    if (el) rowAnchorsRef.current.set(name, el);
    else rowAnchorsRef.current.delete(name);
  }, []);

  const recalcLinks = useCallback(() => {
    const svg = svgRef.current;
    if (!svg || view !== 'route') return;
    const sr = svg.getBoundingClientRect();
    if (sr.width < 10 || sr.height < 10) return;

    const ctr = (el) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.left + r.width / 2 - sr.left,
        y: r.top + r.height / 2 - sr.top,
      };
    };
    const pathOf = (p1, p2) => {
      const dx = Math.abs(p2.x - p1.x);
      const d = Math.max(36, dx * 0.64);
      return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${(p1.x + d).toFixed(
        1
      )} ${p1.y.toFixed(1)}, ${(p2.x - d).toFixed(1)} ${p2.y.toFixed(
        1
      )}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    };

    let left = null;
    if (activeLabelRef.current && anchorLeftRef.current) {
      const labelRect = activeLabelRef.current.getBoundingClientRect();
      const labelMidY = labelRect.top + labelRect.height / 2;
      const tagRect = tagScrollRef.current
        ? tagScrollRef.current.getBoundingClientRect()
        : null;
      const labelVisible =
        !tagRect ||
        (labelMidY >= tagRect.top + 4 && labelMidY <= tagRect.bottom - 4);
      if (labelVisible) {
        left = pathOf(
          ctr(activeLabelRef.current),
          ctr(anchorLeftRef.current)
        );
      }
    }

    const right = [];
    let flight = null;
    if (anchorRightRef.current) {
      const p0 = ctr(anchorRightRef.current);
      const scrollRect = listScrollRef.current
        ? listScrollRef.current.getBoundingClientRect()
        : null;
      visibleCombinedItems.forEach((it) => {
        if (!activeSet.has(it.model_name)) return;
        const aEl = rowAnchorsRef.current.get(it.model_name);
        if (!aEl) return;
        const pt = ctr(aEl);
        if (scrollRect) {
          const absY = pt.y + sr.top;
          if (absY < scrollRect.top + 8 || absY > scrollRect.bottom - 8) {
            return;
          }
        }
        const d = pathOf(p0, pt);
        const isFlight = globalEnabled && it.model_name === primaryModel;
        if (isFlight) {
          flight = d;
        } else {
          right.push({ key: it.model_name, d });
        }
      });
    }

    setPaths({ left, right, flight });
  }, [
    view,
    visibleCombinedItems,
    activeSet,
    globalEnabled,
    primaryModel,
  ]);

  useLayoutEffect(() => {
    const id = requestAnimationFrame(recalcLinks);
    return () => cancelAnimationFrame(id);
  }, [recalcLinks, queueSearch, activeTagObj?.tag, effectiveLimit]);

  useEffect(() => {
    if (view !== 'route') return undefined;
    let rafId = 0;
    const schedule = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        recalcLinks();
      });
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && workbenchRef.current) {
      ro = new ResizeObserver(schedule);
      ro.observe(workbenchRef.current);
    }
    const t1 = setTimeout(schedule, 80);
    const t2 = setTimeout(schedule, 260);
    return () => {
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      if (ro) ro.disconnect();
      clearTimeout(t1);
      clearTimeout(t2);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [view, recalcLinks]);

  const handleSwitchTag = (targetTag) => {
    if (!targetTag || targetTag === activeTagObj?.tag) return;
    setEditingTagName(false);
    onSelectTag(targetTag);
  };

  const startEditTagName = () => {
    if (!activeTagObj?.tag) return;
    cancelEditRef.current = false;
    setTagNameDraft(activeTagObj.tag);
    setEditingTagName(true);
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  };

  const commitTagNameEdit = async () => {
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      setEditingTagName(false);
      return;
    }
    if (!editingTagName || renamingTag) return;
    const oldTag = activeTagObj?.tag || '';
    const trimmed = String(tagNameDraft || '').trim();
    if (!trimmed || trimmed === oldTag) {
      setEditingTagName(false);
      return;
    }
    if (!onRenameTag) {
      setEditingTagName(false);
      onOpenEditTag?.(activeTagObj);
      return;
    }
    setRenamingTag(true);
    renamingRef.current = true;
    try {
      const ok = await onRenameTag(oldTag, trimmed);
      if (ok) {
        setEditingTagName(false);
      } else {
        // 提交失败：保留编辑态并恢复焦点，方便改名后重试
        requestAnimationFrame(() => {
          renameInputRef.current?.focus();
          renameInputRef.current?.select();
        });
      }
    } finally {
      renamingRef.current = false;
      setRenamingTag(false);
    }
  };

  // 失焦不再自动提交（防误触）：只关闭编辑态
  const handleRenameBlur = (e) => {
    if (renamingRef.current) return;
    const next = e.relatedTarget;
    if (next && e.currentTarget.contains(next)) return;
    cancelEditRef.current = false;
    setEditingTagName(false);
  };

  const handleCopyTag = () => {
    if (!activeTagObj?.tag) return;
    try {
      navigator.clipboard?.writeText?.(activeTagObj.tag)?.catch(() => {});
    } catch {
      // clipboard unavailable (insecure context) — keep the visual feedback
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDragEnd = (event) => {
    if (noDrag) return;
    const { active, over } = event;
    if (!over || active.id === over.id || !effectiveDraft) return;
    const names = orderedActiveItems.map((it) => it.model_name);
    const oldIdx = names.indexOf(active.id);
    const newIdx = names.indexOf(over.id);
    if (oldIdx < 0 || newIdx < 0 || oldIdx === newIdx) return;
    const nextOrder = arrayMove(names, oldIdx, newIdx);
    setDraft((prev) => ({
      ...(prev || baseSnapshot),
      order: nextOrder,
      manualSort: true,
      localSort: true,
      reordered: true,
    }));
  };

  const handleMoveByKey = (modelName, dir) => {
    if (noDrag) return;
    const names = orderedActiveItems.map((it) => it.model_name);
    const idx = names.indexOf(modelName);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= names.length) return;
    const nextOrder = arrayMove(names, idx, target);
    setDraft((prev) => ({
      ...(prev || baseSnapshot),
      order: nextOrder,
      manualSort: true,
      localSort: true,
      reordered: true,
    }));
  };

  const normalizeCreatorList = (list) => {
    const out = [];
    const seen = new Set();
    (list || []).forEach((raw) => {
      const v = String(raw || '').trim();
      if (!v) return;
      const hit = vendorOptions.find(
        (o) => String(o.value).toLowerCase() === v.toLowerCase()
      );
      const val = hit ? hit.value : v;
      const key = val.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(val);
    });
    return out;
  };

  const handleSaveDraft = async () => {
    if (!draft || !activeTagObj || !isDirty) return;
    const creators = normalizeCreatorList(draft.creators);
    const creatorChanged =
      normalizeCreatorsKey(creators) !==
      normalizeCreatorsKey(baseSnapshot?.creators || []);
    const metricChanged = draft.metric !== baseSnapshot?.metric;
    const patch = {
      metric: draft.metric,
      creator: creators.join(','),
      max_candidates: Number(draft.max_candidates || 0),
    };
    if (creatorChanged) {
      patch.custom_order = undefined;
    } else if (draft.reordered) {
      // 仅真正拖拽/键盘调序过才把本地顺序写死进 custom_order
      patch.custom_order = draft.order;
    } else if (metricChanged) {
      // 改了排序维度：不再把手动顺序写死，让新维度重新自动排序
      patch.custom_order = undefined;
    } else if (
      Array.isArray(activeTagObj.custom_order) &&
      activeTagObj.custom_order.length > 0
    ) {
      // 与排序无关的保存（如顺延上限）：原样保留服务端已有的手动顺序
      patch.custom_order = activeTagObj.custom_order;
    }
    const ok = await onSaveRuleDraft(activeTagObj.tag, patch);
    if (ok) {
      // 保存成功：丢弃本地草稿，回落到服务端返回的最新快照
      setDraft(null);
    }
  };

  const handleResetOrder = async () => {
    if (!activeTagObj) return;
    const ok = await onResetOrder(activeTagObj.tag);
    if (ok && baseSnapshot) {
      // 恢复自动排序成功后立即清掉本地「手动优先」草稿，避免卡在脏态
      setDraft({ ...baseSnapshot, manualSort: false });
      // 用户显式要求按自动顺序排列 → 允许视觉槽位重排
      requestResort();
    }
  };

  const handleUndoDraft = () => {
    if (baseSnapshot) {
      setDraft({ ...baseSnapshot });
      // 放弃本地调整 → 视觉顺序回到服务端顺序
      requestResort();
    }
  };
  const totalBoardPages = Math.max(
    1,
    Math.ceil(filteredRankedModels.length / modelPageSize)
  );
  const safeBoardPage = Math.min(boardPage, totalBoardPages);
  const pagedRankedModels = useMemo(() => {
    const start = (safeBoardPage - 1) * modelPageSize;
    return filteredRankedModels.slice(start, start + modelPageSize);
  }, [filteredRankedModels, safeBoardPage, modelPageSize]);

  useEffect(() => {
    setBoardPage(1);
  }, [modelSearch, onlyMatched, modelPageSize]);

  const syncClass = syncing
    ? 'is-busy'
    : !status?.last_sync_time
    ? 'is-idle'
    : status?.last_sync_ok
    ? ''
    : 'is-error';

  const syncText = syncing
    ? '同步中…'
    : !status?.last_sync_time
    ? '未同步'
    : status?.last_sync_ok
    ? formatSyncTime(status.last_sync_time)
    : '同步失败';

  const syncTip = !status?.last_sync_time
    ? '尚未同步过榜单'
    : `${status?.release_date ? `期号 ${status.release_date} · ` : ''}${
        status?.last_sync_msg ||
        (status?.last_sync_ok ? '上次同步成功' : '上次同步失败')
      }`;

  const getTagCount = (t) => {
    const items = Array.isArray(t.candidate_items)
      ? t.candidate_items.filter((it) => !it.disabled)
      : (t.candidates || []).map((m) => ({ model_name: m }));
    const lim = !allowFallback
      ? 1
      : Math.max(
          1,
          Number(t.max_candidates || 0) > 0
            ? Number(t.max_candidates)
            : Number(globalLimit || 3)
        );
    return Math.min(items.length, lim);
  };

  const cLink = globalEnabled ? 'var(--rf-link-left)' : 'var(--rf-link-off)';
  const cFallback = globalEnabled ? 'var(--rf-link-sub)' : 'var(--rf-link-off)';
  const cFlight = globalEnabled ? 'var(--rf-link-main)' : 'var(--rf-link-off)';
  const activeCount = activeSet.size;
  const enabledCount = orderedActiveItems.length;

  return (
    <div className={`rf-app${globalEnabled ? '' : ' global-off'}`}>
      <header className='rf-topbar'>
        <div className='rf-brand'>
          <span className='rf-brand-name'>智能路由</span>
        </div>
        <div className='rf-view-tabs'>
          <button
            type='button'
            className={`rf-tab${view === 'route' ? ' is-active' : ''}`}
            onClick={() => setView('route')}
          >
            路由配置
          </button>
          <button
            type='button'
            className={`rf-tab${view === 'board' ? ' is-active' : ''}`}
            onClick={() => setView('board')}
          >
            模型排行
          </button>
          <button
            type='button'
            className={`rf-tab${view === 'logs' ? ' is-active' : ''}`}
            onClick={() => setView('logs')}
          >
            同步日志
          </button>
        </div>

        <div className='rf-tb-spacer' />

        <Tooltip content={syncTip}>
          <div className={`rf-sync-pill ${syncClass}`}>
            <span className='rf-sync-dot' />
            <span className='rf-sync-text'>{syncText}</span>
          </div>
        </Tooltip>
        <button
          type='button'
          className={`rf-btn sm ${
            !status?.last_sync_time ? 'soft-accent' : 'ghost'
          }`}
          disabled={syncing}
          onClick={onSyncNow}
        >
          <RefreshCw size={13} className={syncing ? 'rf-spin-icon' : ''} />
          <span>{syncing ? '同步中' : '立即同步'}</span>
        </button>
        <button
          type='button'
          className='rf-btn sm ghost'
          onClick={onOpenSettings}
        >
          <Settings size={13} />
          <span>全局设置</span>
        </button>
        <div className='rf-tb-divider' />
        <label className='rf-master-toggle' title='全局智能路由开关'>
          <span className='rf-tb-label'>
            {globalEnabled ? '已开启' : '已暂停'}
          </span>
          <button
            type='button'
            className={`rf-switch${globalEnabled ? ' on' : ''}`}
            aria-label='全局总开关'
            onClick={() => onToggleGlobal(!globalEnabled)}
          />
        </label>
      </header>

      <main className='rf-main'>
        {view === 'route' && (
          <div className='rf-workbench' ref={workbenchRef}>
            <svg className='rf-links' ref={svgRef} aria-hidden='true'>
              {paths.left && (
                <path
                  d={paths.left}
                  fill='none'
                  stroke={cLink}
                  strokeWidth={1.5}
                  strokeLinecap='round'
                />
              )}
              {paths.right.map((p) => (
                <path
                  key={p.key}
                  d={p.d}
                  fill='none'
                  stroke={cFallback}
                  strokeWidth={1.5}
                  strokeLinecap='round'
                />
              ))}
              {paths.flight && (
                <path
                  d={paths.flight}
                  fill='none'
                  stroke={cFlight}
                  strokeWidth={2.2}
                  strokeLinecap='round'
                  strokeDasharray='7 6'
                  className={globalEnabled ? 'rf-flight' : undefined}
                />
              )}
            </svg>

            <aside className='rf-col rf-col-left'>
              <div className='rf-col-head'>
                <span className='rf-col-title'>
                  路由标签 <span className='rf-num'>{tagList.length}</span>
                </span>
                <Tooltip content='新建标签'>
                  <button
                    type='button'
                    className='rf-icon-btn'
                    onClick={onOpenAddTag}
                  >
                    <Plus size={14} />
                  </button>
                </Tooltip>
              </div>

              <div className='rf-tag-scroll' ref={tagScrollRef}>
                <div className='rf-tag-list'>
                  {tagList.map((t) => {
                    const isActive = activeTagObj?.tag === t.tag;
                    const tagCount = getTagCount(t);
                    const isEmpty = tagCount === 0;
                    return (
                        <button
                          key={t.tag}
                          type='button'
                          title={isEmpty ? '当前无可用模型' : undefined}
                          className={`rf-label-item${
                            isActive ? ' is-active' : ''
                          }`}
                          onClick={() => handleSwitchTag(t.tag)}
                        >
                          <span
                            className={`rf-label-icon is-${
                              t.metric || 'intelligence'
                            }`}
                          >
                            {renderMetricIcon(t.metric, 13)}
                          </span>
                          <span className='rf-label-name'>{t.tag}</span>
                          <span
                            className={`rf-label-n${
                              isEmpty ? ' is-empty' : ''
                            }`}
                          >
                            {tagCount}
                          </span>
                          {isActive && (
                            <span
                              className='rf-label-anchor'
                              ref={activeLabelRef}
                            />
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>
            </aside>

            <section className='rf-col rf-col-mid'>
              <div className='rf-col-head'>
                <span className='rf-col-title'>路由规则</span>
                {activeTagObj && (
                  <span className='rf-col-actions'>
                    <Tooltip content={copied ? '已复制' : '复制标签名'}>
                      <button
                        type='button'
                        className='rf-icon-btn'
                        onClick={handleCopyTag}
                      >
                        {copied ? (
                          <Check size={13} className='rf-ok-icon' />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    </Tooltip>
                    <Tooltip content='删除标签'>
                      <button
                        type='button'
                        className='rf-icon-btn is-danger'
                        onClick={() => onDeleteTag(activeTagObj.tag)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </Tooltip>
                  </span>
                )}
              </div>

              {activeTagObj && effectiveDraft ? (
                <div className={`rf-card${isDirty ? ' is-dirty' : ''}`}>
                  <span className='rf-anchor-left' ref={anchorLeftRef} />
                  <span className='rf-anchor-right' ref={anchorRightRef} />

                  <div className='rf-tag-hero'>
                    <div className='rf-title-group'>
                      {editingTagName ? (
                        <div
                          className='rf-title-edit-wrap'
                          onBlur={handleRenameBlur}
                        >
                          <div className='rf-title-edit-row'>
                            <input
                              ref={renameInputRef}
                              type='text'
                              className='rf-title-input'
                              value={tagNameDraft}
                              disabled={renamingTag}
                              onChange={(e) => setTagNameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitTagNameEdit();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEditRef.current = true;
                                  setEditingTagName(false);
                                }
                              }}
                            />
                            <button
                              type='button'
                              className='rf-icon-btn rf-title-ok'
                              title='确认改名（Enter）'
                              aria-label='确认改名'
                              disabled={renamingTag}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={commitTagNameEdit}
                            >
                              <Check size={14} />
                            </button>
                          </div>
                          <div className='rf-title-hint'>
                            改名会影响客户端调用的虚拟模型名
                          </div>
                        </div>
                      ) : (
                        <>
                          <h1
                            className='rf-title'
                            title='点击重命名'
                            onClick={startEditTagName}
                          >
                            {activeTagObj.tag}
                          </h1>
                          <Tooltip content='重命名'>
                            <button
                              type='button'
                              className='rf-icon-btn rf-title-edit'
                              onClick={startEditTagName}
                            >
                              <Pencil size={13} />
                            </button>
                          </Tooltip>
                        </>
                      )}
                    </div>
                    <span className='rf-meta-pill accent'>
                      {activeCount} / {enabledCount} 生效
                    </span>
                  </div>

                  <div className='rf-form'>
                    <div className='rf-field-grid'>
                      <div className='rf-field'>
                        <div className='rf-field-label'>排序维度</div>
                        <FlowDropdown
                          options={SORT_OPTS}
                          value={effectiveDraft.metric}
                          onChange={(v) =>
                            setDraft((prev) => ({
                              ...(prev || baseSnapshot),
                              metric: v,
                            }))
                          }
                        />
                      </div>
                      <div className='rf-field'>
                        <div className='rf-field-label'>顺延上限</div>
                        <FlowDropdown
                          options={spillOptions}
                          value={String(effectiveDraft.max_candidates || 0)}
                          onChange={(v) =>
                            setDraft((prev) => ({
                              ...(prev || baseSnapshot),
                              max_candidates: parseInt(v, 10) || 0,
                            }))
                          }
                        />
                      </div>
                    </div>

                    <div className='rf-field'>
                      <div className='rf-field-label'>厂商范围</div>
                      <FlowDropdown
                        multi
                        options={vendorOptions}
                        value={effectiveDraft.creators}
                        emptyText='全部厂商'
                        foot='修改厂商范围会重置手动排序'
                        onChange={(vals) =>
                          setDraft((prev) => ({
                            ...(prev || baseSnapshot),
                            creators: vals,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className='rf-props'>
                    <div className='rf-prop'>
                      <span className='rf-prop-k'>排序模式</span>
                      <span className='rf-prop-right'>
                        <span
                          className={`rf-mode-badge${
                            effectiveDraft.manualSort ? ' is-manual' : ''
                          }`}
                        >
                          {effectiveDraft.manualSort ? '手动' : '自动'}
                        </span>
                        {effectiveDraft.manualSort && (
                          <Tooltip content='清除手动顺序，恢复按榜单评分排序'>
                            <button
                              type='button'
                              className='rf-reset-btn'
                              onClick={handleResetOrder}
                            >
                              <RotateCcw size={11} />
                              <span>恢复自动</span>
                            </button>
                          </Tooltip>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className='rf-card-foot'>
                    <span className={`rf-status${isDirty ? ' dirty' : ''}`}>
                      <i className='rf-dot' />
                      <span>{isDirty ? '待保存' : '已保存'}</span>
                    </span>
                    <div className='rf-foot-actions'>
                      {isDirty && (
                        <button
                          type='button'
                          className='rf-btn sm ghost'
                          onClick={handleUndoDraft}
                        >
                          撤销
                        </button>
                      )}
                      <button
                        type='button'
                        className={`rf-btn sm primary${
                          !isDirty ? ' is-off' : ''
                        }`}
                        disabled={!isDirty || saving}
                        onClick={handleSaveDraft}
                      >
                        {saving ? '保存中…' : '保存'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className='rf-empty'>暂无标签，点击左侧 + 新建</div>
              )}
            </section>

            <section className='rf-col rf-col-right'>
              <div className='rf-col-head'>
                <span className='rf-col-title'>
                  候选队列
                  {!globalEnabled && <span className='rf-count off'>已暂停</span>}
                </span>
                <div className='rf-search'>
                  <Search size={13} />
                  <input
                    type='text'
                    value={queueSearch}
                    placeholder='筛选模型'
                    autoComplete='off'
                    spellCheck={false}
                    onChange={(e) => setQueueSearch(e.target.value)}
                  />
                  {queueSearch && (
                    <button
                      type='button'
                      className='rf-search-clear'
                      onClick={() => setQueueSearch('')}
                      aria-label='清空搜索'
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div className='rf-queue-filters'>
                {queueFilterOptions.map((f) => (
                  <button
                    key={f.value}
                    type='button'
                    className={`rf-fchip${queueFilter === f.value ? ' on' : ''}`}
                    onClick={() => setQueueFilter(f.value)}
                  >
                    {f.label}
                    <span className='rf-fchip-n'>{f.count}</span>
                  </button>
                ))}
                {disabledQueueItems.length > 0 && (
                  <button
                    type='button'
                    className='rf-fchip action'
                    title='直接启用当前标签下全部已禁用模型'
                    onClick={() => {
                      if (!activeTagObj) return;
                      beginScrollLock();
                      onEnableAllModels?.(activeTagObj.tag);
                    }}
                  >
                    全部启用
                  </button>
                )}
              </div>

              <div className='rf-list-scroll' ref={listScrollRef}>
                {noDrag && filteredCombinedItems.length > 0 && (
                  <div className='rf-queue-hint'>
                    当前为筛选视图，清空搜索与筛选后可拖拽调序
                  </div>
                )}
                {filteredCombinedItems.length === 0 ? (
                  <div className='rf-empty'>
                    {queueSearch || queueFilter !== 'all'
                      ? '无匹配模型'
                      : '暂无候选模型'}
                  </div>
                ) : (
                  <>
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={visibleCombinedItems
                          .filter((it) => !it.disabled)
                          .map((it) => it.model_name)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className='rf-rows'>
                          {visibleCombinedItems.map((item) => {
                            const inLimit = activeSet.has(item.model_name);
                            const role = item.disabled
                              ? 'disabled'
                              : !inLimit
                              ? 'standby'
                              : item.model_name === primaryModel
                              ? 'primary'
                              : 'fallback';
                            return (
                              <SortableCandidateRow
                                key={item.model_name}
                                item={item}
                                index={activeIndexMap.get(item.model_name) || 0}
                                vendor={inferVendor(item.model_name, vendorMap)}
                                showVendor={showRowVendor}
                                role={role}
                                dragDisabled={noDrag}
                                toggling={Boolean(
                                  togglingModels?.has(item.model_name)
                                )}
                                onToggle={(name, disable) => {
                                  if (!activeTagObj) return;
                                  if (togglingModels?.has(name)) return;
                                  // 先锁住列表滚动位置，再触发开关（父组件是异步保存）
                                  beginScrollLock();
                                  onToggleModelDisabled(
                                    activeTagObj.tag,
                                    name,
                                    disable
                                  );
                                }}
                                onMoveByKey={handleMoveByKey}
                                registerAnchor={registerAnchor}
                              />
                            );
                          })}
                        </div>
                      </SortableContext>
                    </DndContext>
                  </>
                )}
              </div>
            </section>
          </div>
        )}

        {view === 'board' && (
          <section className='rf-view-panel'>
            <div className='rf-panel-inner'>
              <div className='rf-panel-head-row'>
                <div>
                  <h2 className='rf-panel-h'>
                    模型排行 ({filteredRankedModels.length})
                  </h2>
                  <p className='rf-panel-sub'>
                    按榜单聚合，展示已匹配的渠道模型与三维能力分
                  </p>
                </div>
                <button
                  type='button'
                  className='rf-btn sm primary'
                  onClick={onOpenManualAdd}
                >
                  <Plus size={13} />
                  <span>添加评分</span>
                </button>
              </div>

              <div className='rf-board-toolbar'>
                <div className='rf-search rf-board-search'>
                  <Search size={13} />
                  <input
                    type='text'
                    value={modelSearch}
                    placeholder='搜索榜单或模型名…'
                    onChange={(e) => onModelSearchChange(e.target.value)}
                  />
                  {modelSearch && (
                    <button
                      type='button'
                      className='rf-search-clear'
                      onClick={() => onModelSearchChange('')}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <label className='rf-only-matched'>
                  <button
                    type='button'
                    className={`rf-switch${onlyMatched ? ' on' : ''}`}
                    onClick={() => onOnlyMatchedChange(!onlyMatched)}
                  />
                  <span>仅看已匹配</span>
                </label>
              </div>

              {pagedRankedModels.length === 0 ? (
                <div className='rf-empty'>
                  {modelSearch || onlyMatched
                    ? '没有匹配的模型'
                    : '暂无评分数据，点击右上角「立即同步」'}
                </div>
              ) : (
                <>
                  <table className='rf-board-table'>
                    <thead>
                      <tr>
                        <th style={{ width: 72 }}>排名</th>
                        <th>模型</th>
                        <th>匹配渠道模型</th>
                        <th className='rf-num'>
                          <span className='rf-th'>
                            <Brain size={13} />
                            综合
                          </span>
                        </th>
                        <th className='rf-num'>
                          <span className='rf-th'>
                            <Code2 size={13} />
                            代码
                          </span>
                        </th>
                        <th className='rf-num'>
                          <span className='rf-th'>
                            <Bot size={13} />
                            智能体
                          </span>
                        </th>
                        <th style={{ width: 124, textAlign: 'center' }}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedRankedModels.map((row) => {
                        const matched = Array.isArray(row.matched_models)
                          ? row.matched_models
                          : [];
                        const first = matched[0];
                        const extra = matched.length - 1;
                        return (
                          <tr key={row.key}>
                            <td>
                              <span className='rf-rank-wrap'>
                                {row.rank === 1 && (
                                  <Crown
                                    size={12}
                                    color='#d97706'
                                    fill='#fbbf24'
                                    className='rf-crown'
                                  />
                                )}
                                <span
                                  className={`rf-rank-badge${
                                    row.rank === 1
                                      ? ' r1'
                                      : row.rank === 2
                                      ? ' r2'
                                      : row.rank === 3
                                      ? ' r3'
                                      : ''
                                  }`}
                                >
                                  #{row.rank}
                                </span>
                              </span>
                            </td>
                            <td>
                              <span className='rf-board-name'>
                                {row.board_name || '-'}
                              </span>
                            </td>
                            <td>
                              <div className='rf-match-chips'>
                                {!first ? (
                                  <span className='rf-chip mute'>未匹配</span>
                                ) : (
                                  <Popover
                                    trigger='hover'
                                    position='top'
                                    content={
                                      <div
                                        style={{
                                          padding: '4px 2px',
                                          maxWidth: 360,
                                        }}
                                      >
                                        <div
                                          style={{
                                            fontSize: 12,
                                            marginBottom: 6,
                                            opacity: 0.75,
                                          }}
                                        >
                                          已匹配 {matched.length} 个模型：
                                        </div>
                                        <div
                                          style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 6,
                                          }}
                                        >
                                          {matched.map((m) => {
                                            const chs = getModelChannels(
                                              m,
                                              status?.model_channels,
                                              candidateChannels
                                            );
                                            return (
                                              <div
                                                key={m}
                                                style={{
                                                  display: 'flex',
                                                  flexDirection: 'column',
                                                  alignItems: 'flex-start',
                                                  gap: 3,
                                                }}
                                              >
                                                <span className='rf-chip'>
                                                  {m}
                                                </span>
                                                {chs.length > 0 ? (
                                                  <div
                                                    style={{
                                                      display: 'flex',
                                                      flexWrap: 'wrap',
                                                      gap: '2px 8px',
                                                      paddingLeft: 2,
                                                    }}
                                                  >
                                                    {chs.map((ch, i) => (
                                                      <span
                                                        key={`${ch?.id ?? ''}-${
                                                          ch?.name ?? ''
                                                        }-${i}`}
                                                        style={{
                                                          fontSize: 11,
                                                          opacity: 0.7,
                                                          wordBreak:
                                                            'break-all',
                                                        }}
                                                      >
                                                        {ch?.id != null
                                                          ? `#${ch.id} `
                                                          : ''}
                                                        {ch?.name}
                                                      </span>
                                                    ))}
                                                  </div>
                                                ) : (
                                                  <span
                                                    style={{
                                                      fontSize: 11,
                                                      opacity: 0.45,
                                                      paddingLeft: 2,
                                                    }}
                                                  >
                                                    未绑定启用渠道
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    }
                                  >
                                    <span className='rf-chip-wrap'>
                                      <span className='rf-chip'>{first}</span>
                                      {extra > 0 && (
                                        <span className='rf-chip more'>
                                          +{extra}
                                        </span>
                                      )}
                                    </span>
                                  </Popover>
                                )}
                              </div>
                            </td>
                            <td className='rf-num'>
                              {Number(row.intelligence_score || 0).toFixed(1)}
                            </td>
                            <td className='rf-num'>
                              {Number(row.coding_score || 0).toFixed(1)}
                            </td>
                            <td className='rf-num'>
                              {Number(row.agentic_score || 0).toFixed(1)}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <div className='rf-board-actions'>
                                <button
                                  type='button'
                                  className='rf-btn sm ghost'
                                  onClick={() => onOpenEditScore(row)}
                                >
                                  改分
                                </button>
                                <button
                                  type='button'
                                  className='rf-btn sm danger'
                                  onClick={() => {
                                    Modal.confirm({
                                      title: `确定删除「${
                                        row.board_name ||
                                        row.primary_model_name ||
                                        ''
                                      }」？`,
                                      content:
                                        '删除后需重新同步榜单才会恢复。',
                                      okText: '删除',
                                      cancelText: '取消',
                                      okType: 'danger',
                                      okButtonProps: {
                                        type: 'danger',
                                        theme: 'solid',
                                      },
                                      onOk: () => onDeleteModel(row.id),
                                    });
                                  }}
                                >
                                  删除
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <div className='rf-pagination'>
                    <span>
                      第 {safeBoardPage} / {totalBoardPages} 页 · 共{' '}
                      {filteredRankedModels.length} 条
                    </span>
                    <select
                      className='rf-page-select'
                      value={modelPageSize}
                      onChange={(e) =>
                        onModelPageSizeChange(Number(e.target.value))
                      }
                    >
                      {[10, 20, 50, 100].map((sz) => (
                        <option key={sz} value={sz}>
                          {sz} / 页
                        </option>
                      ))}
                    </select>
                    <button
                      type='button'
                      className='rf-btn sm ghost'
                      disabled={safeBoardPage <= 1}
                      onClick={() => setBoardPage((p) => Math.max(1, p - 1))}
                    >
                      上一页
                    </button>
                    <button
                      type='button'
                      className='rf-btn sm ghost'
                      disabled={safeBoardPage >= totalBoardPages}
                      onClick={() =>
                        setBoardPage((p) => Math.min(totalBoardPages, p + 1))
                      }
                    >
                      下一页
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {view === 'logs' && (
          <section className='rf-view-panel'>
            <div className='rf-panel-inner'>
              <div className='rf-panel-head-row'>
                <div>
                  <h2 className='rf-panel-h'>
                    同步日志 ({status?.logs?.length || 0})
                  </h2>
                  <p className='rf-panel-sub'>榜单拉取与匹配记录</p>
                </div>
              </div>

              {!status?.logs?.length ? (
                <div className='rf-empty'>暂无同步日志</div>
              ) : (
                <div className='rf-log-list'>
                  {status.logs.map((l, idx) => {
                    const lv =
                      l.level === 'error'
                        ? 'err'
                        : l.level === 'warn'
                        ? 'warn'
                        : 'ok';
                    const lvText =
                      lv === 'err' ? '错误' : lv === 'warn' ? '警告' : '正常';
                    return (
                      <div key={`${l.time}-${idx}`} className='rf-log-row'>
                        <span className='rf-log-time'>
                          {formatFullTime(l.time)}
                        </span>
                        <span className={`rf-log-level ${lv}`}>
                          <i className='rf-log-dot' />
                          {lvText}
                        </span>
                        <span className='rf-log-msg'>{l.message}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {view === 'route' && (
        <footer className='rf-legend'>
          <span className='rf-lg-item'>
            <span className='rf-lg-dash' />
            首选模型
          </span>
          <span className='rf-lg-item'>
            <span className='rf-lg-solid' />
            顺延候选
          </span>
          <span className='rf-lg-spacer' />
          <span className='rf-lg-hint'>
            {noDrag
              ? '清空搜索与筛选后可调序'
              : '拖拽调序 · 开关即时生效'}
          </span>
        </footer>
      )}
    </div>
  );
};

export default RefFlowWorkbench;
