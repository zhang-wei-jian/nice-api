/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Button, Popover, Select, Toast, Tooltip } from '@douyinfe/semi-ui';
import {
  ArrowUp,
  Bug,
  History,
  ImagePlus,
  MessageSquarePlus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { selectFilter } from '../../helpers';
import { usePlayground } from '../../contexts/PlaygroundContext';

const AISTUDIO_CSS = `
.ais-root {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 60px);
  height: calc(100dvh - 60px);
  width: 100%;
  overflow: hidden;
  background: var(--semi-color-bg-0);
  color: var(--semi-color-text-0);
}
.ais-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 48px;
  padding: 0 16px 0 20px;
  border-bottom: 1px solid var(--semi-color-border);
  background: var(--semi-color-bg-0);
}
.ais-toolbar-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
  color: var(--semi-color-text-0);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ais-session {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.ais-scroller {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-top: 16px;
  outline: none;
}
.ais-scroller::-webkit-scrollbar {
  width: 6px;
}
.ais-scroller::-webkit-scrollbar-thumb {
  background: var(--semi-color-border);
  border-radius: 3px;
}
.ais-session-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 20px 28px;
  box-sizing: border-box;
}
.ais-turn {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  padding: 10px 14px 16px;
  border: 1px solid transparent;
  border-radius: 10px;
  box-sizing: border-box;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.ais-turn:hover {
  border-color: var(--semi-color-border);
}
.ais-turn-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 22px;
  margin-bottom: 6px;
}
.ais-author-label {
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  color: var(--semi-color-text-2);
  user-select: none;
}
.ais-turn-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border-radius: 999px;
  background: var(--semi-color-bg-1);
  border: 1px solid var(--semi-color-border);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.18s ease;
}
.ais-turn:hover .ais-turn-actions,
.ais-turn:focus-within .ais-turn-actions {
  opacity: 1;
  pointer-events: auto;
}
@media (hover: none) {
  .ais-turn-actions {
    opacity: 1;
    pointer-events: auto;
  }
}
.ais-turn-body {
  width: 100%;
  min-width: 0;
  font-size: 14px;
  line-height: 1.65;
  color: var(--semi-color-text-0);
  overflow-wrap: break-word;
}
.ais-turn-body .prose {
  max-width: none !important;
  color: var(--semi-color-text-0);
}
.ais-turn-body .prose.user-message {
  color: var(--semi-color-text-0);
}
.ais-bottom-fade {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 36px;
  background: linear-gradient(to top, var(--semi-color-bg-0) 0%, transparent 100%);
  pointer-events: none;
  z-index: 2;
}
.ais-zero {
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  max-width: 976px;
  min-height: 100%;
  margin: 0 auto;
  padding: 40px 24px 60px;
  box-sizing: border-box;
}
.ais-zero h3 {
  margin: 0 0 10px;
  font-size: 28px;
  font-weight: 500;
  letter-spacing: -0.5px;
  line-height: 1.25;
  color: var(--semi-color-text-0);
}
@property --ais-neon-angle {
  syntax: '<angle>';
  initial-value: 0deg;
  inherits: false;
}
@keyframes ais-neon-spin {
  to {
    --ais-neon-angle: 360deg;
  }
}
@keyframes ais-empty-arrive {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
}
.ais-zero h3,
.ais-zero p,
.ais-starters li {
  animation: ais-empty-arrive 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.ais-zero p {
  margin: 0 0 24px;
  font-size: 14px;
  color: var(--semi-color-text-2);
  animation-delay: 60ms;
}
.ais-starters li {
  position: relative;
  animation-delay: calc(0.14s + var(--i, 0) * 50ms);
}
.ais-starters li::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 16px;
  background: conic-gradient(
    from var(--ais-neon-angle),
    rgba(34, 211, 238, 0.85),
    rgba(99, 102, 241, 0.85),
    rgba(232, 121, 249, 0.85),
    rgba(244, 63, 94, 0.75),
    rgba(250, 204, 21, 0.7),
    rgba(52, 211, 153, 0.85),
    rgba(34, 211, 238, 0.85)
  );
  filter: blur(16px);
  opacity: 0;
  pointer-events: none;
  z-index: 0;
  transition: opacity 0.3s ease;
}
.ais-starters li:hover::after,
.ais-starters:not(:has(li:hover)) li:first-child::after {
  opacity: 0.75;
  animation: ais-neon-spin 2.4s linear infinite;
}
.ais-starters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  padding: 0;
  margin: 0;
}
.ais-starter-btn {
  position: relative;
  z-index: 1;
  padding: 8px 14px;
  border-radius: 12px;
  border: 1px solid var(--semi-color-border);
  background: var(--semi-color-bg-1);
  color: var(--semi-color-text-1);
  font-size: 13px;
  cursor: pointer;
  transition: background-color 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
}
.ais-starter-btn::before {
  content: '';
  position: absolute;
  inset: -1.5px;
  padding: 2px;
  border-radius: 13px;
  background: conic-gradient(
    from var(--ais-neon-angle),
    #22d3ee,
    #6366f1,
    #e879f9,
    #f43f5e,
    #facc15,
    #34d399,
    #22d3ee
  );
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  opacity: 0;
  pointer-events: none;
  z-index: 1;
  transition: opacity 0.25s ease;
}
.ais-starter-btn:hover,
.ais-starters:not(:has(li:hover)) li:first-child .ais-starter-btn {
  background: var(--semi-color-bg-1);
  border-color: transparent;
}
.ais-starter-btn:hover::before,
.ais-starters:not(:has(li:hover)) li:first-child .ais-starter-btn::before {
  opacity: 1;
  animation: ais-neon-spin 2.4s linear infinite;
}
.ais-prompt-wrap {
  flex-shrink: 0;
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 20px 14px;
  box-sizing: border-box;
}
/* 1:1 RunSettingsFrame 丝滑展开/收起侧边栏 */
.ais-run-settings {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 300px;
  height: calc(100vh - 60px);
  margin-top: 60px;
  overflow: hidden;
  border-left: 1px solid var(--semi-color-border);
  background: var(--semi-color-bg-0);
  opacity: 1;
  transition:
    width 200ms ease-in,
    opacity 200ms ease-in,
    border-left-width 200ms ease-in;
}
.ais-run-settings:not(.narrow) > .ais-run-settings-inner {
  width: 299px;
  min-width: 299px;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.ais-run-settings:not(.expanded):not(.narrow) {
  width: 0;
  border-left-width: 0;
  opacity: 0;
  pointer-events: none;
}
.ais-run-settings.narrow {
  position: fixed;
  z-index: 1000;
  top: 0;
  right: 0;
  bottom: 0;
  width: 300px;
  max-width: 100vw;
  height: auto;
  margin-top: 0;
  opacity: 0;
  pointer-events: none;
  transform: translateX(100%);
  box-shadow: -4px 0 20px rgba(0, 0, 0, 0.12);
  transition:
    transform 0.2s cubic-bezier(0.4, 0, 0.2, 0),
    opacity 0.2s cubic-bezier(0.4, 0, 0.2, 0);
}
.ais-run-settings.narrow > .ais-run-settings-inner {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.ais-run-settings.narrow.expanded {
  opacity: 1;
  pointer-events: auto;
  transform: translateX(0);
}
.ais-prompt-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px 10px;
  border: 1px solid var(--semi-color-border);
  border-radius: 12px;
  background: var(--semi-color-bg-1);
  box-shadow: 0 4px 12px -2px rgba(10, 13, 18, 0.08), 0 1px 3px rgba(10, 13, 18, 0.05);
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.ais-prompt-box:focus-within {
  border-color: var(--semi-color-text-3);
  box-shadow: 0 6px 16px -2px rgba(10, 13, 18, 0.1), 0 1px 4px rgba(10, 13, 18, 0.06);
}
.ais-prompt-top {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 6px;
}
.ais-model-pill.semi-select {
  width: auto !important;
  min-width: 0;
  max-width: min(320px, 100%);
  height: 32px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--semi-color-border) !important;
  border-radius: 12px !important;
  background: var(--semi-color-bg-1) !important;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}
.ais-model-pill.semi-select:hover,
.ais-model-pill.semi-select.semi-select-open {
  background: var(--semi-color-fill-0) !important;
  border-color: var(--semi-color-text-3) !important;
}
.ais-model-pill .semi-select-selection {
  font-size: 12px;
  font-weight: 500;
  color: var(--semi-color-text-1);
}
.ais-model-pill .semi-select-arrow {
  color: var(--semi-color-text-2);
  margin-left: 4px;
}
.ais-textarea {
  width: 100%;
  min-height: 36px;
  max-height: 210px;
  padding: 2px 0;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--semi-color-text-0);
  font-size: 14px;
  line-height: 21px;
  font-family: inherit;
  box-sizing: border-box;
  overflow-y: auto;
  text-align: left;
}
.ais-textarea::placeholder {
  color: var(--semi-color-text-2);
}
.ais-prompt-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ais-attach-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.ais-attach-thumb {
  position: relative;
  width: 56px;
  height: 56px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--semi-color-border);
  background: var(--semi-color-fill-0);
  flex-shrink: 0;
}
.ais-attach-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ais-attach-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: none;
  background: rgba(0, 0, 0, 0.65);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  transition: background-color 0.15s ease;
}
.ais-attach-remove:hover {
  background: rgba(0, 0, 0, 0.85);
}
.ais-attach-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--semi-color-text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.ais-attach-btn:hover {
  background: var(--semi-color-fill-0);
  color: var(--semi-color-text-0);
}
.ais-send-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 12px;
  background: var(--semi-color-text-0);
  color: var(--semi-color-bg-0);
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.1s ease;
}
.ais-send-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.ais-send-btn:not(:disabled):hover {
  opacity: 0.88;
}
.ais-send-btn:not(:disabled):active {
  transform: scale(0.95);
}
@media (max-width: 768px) {
  .ais-toolbar {
    height: 44px;
    padding: 0 12px;
  }
  .ais-toolbar-title {
    font-size: 15px;
  }
  .ais-scroller {
    padding-top: 8px;
  }
  .ais-session-content {
    padding: 0 10px 20px;
  }
  .ais-turn {
    padding: 8px 10px 12px;
  }
  .ais-prompt-wrap {
    padding: 0 10px max(10px, env(safe-area-inset-bottom));
  }
  .ais-prompt-top {
    margin-bottom: 4px;
  }
  .ais-model-pill.semi-select {
    max-width: 100%;
  }
  .ais-textarea {
    font-size: 16px;
  }
  .ais-zero {
    padding: 20px 14px 28px;
  }
  .ais-zero h3 {
    font-size: 22px;
  }
  .ais-starters {
    flex-direction: column;
    align-items: flex-start;
  }
}
`;

const STARTERS = [
  '用三句话解释量子纠缠',
  '写一个 Go 并发安全缓存示例',
  '帮我润色一段产品更新公告',
];

const formatSessionTime = (iso) => {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMin < 1) return '刚刚';
    if (diffMin < 60) return `${diffMin} 分钟前`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `${diffH} 小时前`;
    return d.toLocaleDateString();
  } catch {
    return '';
  }
};

const ChatArea = ({
  message,
  sessions = [],
  activeSessionId,
  inputs,
  styleState,
  showSettings,
  showDebugPanel,
  onMessageSend,
  onStopGenerator,
  onClearMessages,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  onClearAllSessions,
  onToggleSettings,
  onToggleDebugPanel,
  renderCustomChatContent,
  renderChatBoxAction,
}) => {
  const { t } = useTranslation();
  const {
    onPasteImage,
    onRemoveImage,
    imageUrls = [],
    models,
    selectedModel,
    onModelChange,
  } = usePlayground();
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const scrollerRef = useRef(null);
  const detachedRef = useRef(false);

  const validImages = useMemo(
    () =>
      (imageUrls || [])
        .map((url, idx) => ({ url, idx }))
        .filter((item) => item.url && item.url.trim() !== ''),
    [imageUrls],
  );

  const isGenerating = message.some(
    (m) => m.status === 'loading' || m.status === 'incomplete',
  );

  // 自动调整输入框高度
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 210)}px`;
  }, [draft]);

  // 自动滚到底部（用户手动上滑后暂停跟随，回到底部恢复）
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || detachedRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [message]);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    detachedRef.current = !atBottom;
  }, []);

  const handleSend = useCallback(() => {
    const text = draft.trim();
    if ((!text && validImages.length === 0) || isGenerating) return;
    detachedRef.current = false;
    setDraft('');
    onMessageSend(text);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }, [draft, validImages.length, isGenerating, onMessageSend]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  const readImageFiles = useCallback(
    (files) => {
      if (!files || !files.length) return;
      Array.from(files).forEach((file) => {
        if (!file.type || !file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = (event) => {
          if (onPasteImage && event.target?.result) {
            onPasteImage(event.target.result);
          }
        };
        reader.readAsDataURL(file);
      });
    },
    [onPasteImage],
  );

  const handlePaste = useCallback(
    (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.indexOf('image') !== -1) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        readImageFiles(imageFiles);
      }
    },
    [readImageFiles],
  );

  const handleDrop = useCallback(
    (e) => {
      const files = e.dataTransfer?.files;
      if (!files || !files.length) return;
      const hasImage = Array.from(files).some(
        (f) => f.type && f.type.startsWith('image/'),
      );
      if (hasImage) {
        e.preventDefault();
        readImageFiles(files);
      }
    },
    [readImageFiles],
  );

  const roleLabel = (role) => {
    if (role === 'user') return 'User';
    if (role === 'system') return 'System';
    return inputs.model || 'Model';
  };

  return (
    <div className='ais-root'>
      <style>{AISTUDIO_CSS}</style>

      {/* 顶部工具栏 - 1:1 PlaygroundToolbar（桌面与移动端共用，左上角放历史记录/新对话，右上角放调试/设置） */}
      <header className='ais-toolbar'>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
          <Popover
            trigger='click'
            position='bottomLeft'
            visible={historyOpen}
            onVisibleChange={setHistoryOpen}
            content={
              <div
                style={{
                  width: styleState.isMobile ? 280 : 320,
                  maxHeight: 420,
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px 8px',
                    borderBottom: '1px solid var(--semi-color-border)',
                  }}
                >
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: 'var(--semi-color-text-0)',
                    }}
                  >
                    历史记录 ({sessions.length})
                  </span>
                  {sessions.length > 0 && onClearAllSessions && (
                    <Button
                      size='small'
                      theme='borderless'
                      type='danger'
                      onClick={() => {
                        onClearAllSessions();
                        setHistoryOpen(false);
                      }}
                    >
                      清空全部
                    </Button>
                  )}
                </div>
                <div
                  style={{
                    overflowY: 'auto',
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  {sessions.length === 0 ? (
                    <div
                      style={{
                        padding: '24px 12px',
                        textAlign: 'center',
                        fontSize: 12,
                        color: 'var(--semi-color-text-2)',
                      }}
                    >
                      暂无本地历史对话
                    </div>
                  ) : (
                    sessions.map((s) => {
                      const isActive = s.id === activeSessionId;
                      return (
                        <div
                          key={s.id}
                          onClick={() => {
                            if (onSelectSession) onSelectSession(s.id);
                            setHistoryOpen(false);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 10,
                            cursor: 'pointer',
                            background: isActive
                              ? 'var(--semi-color-fill-1)'
                              : 'transparent',
                            border: isActive
                              ? '1px solid var(--semi-color-border)'
                              : '1px solid transparent',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: isActive ? 500 : 400,
                                color: 'var(--semi-color-text-0)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {s.title || '新对话'}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--semi-color-text-2)',
                                marginTop: 2,
                                display: 'flex',
                                gap: 6,
                              }}
                            >
                              {s.model && <span>{s.model}</span>}
                              <span>{formatSessionTime(s.updatedAt)}</span>
                            </div>
                          </div>
                          {onDeleteSession && (
                            <Button
                              size='small'
                              theme='borderless'
                              type='tertiary'
                              icon={<Trash2 size={13} />}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteSession(s.id);
                              }}
                            />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            }
          >
            <span style={{ display: 'inline-flex' }}>
              <Tooltip content={t('历史记录')}>
                <Button
                  icon={<History size={14} />}
                  theme={historyOpen ? 'light' : 'borderless'}
                  type={historyOpen ? 'primary' : 'tertiary'}
                  size='small'
                  className='!rounded-lg'
                >
                  {!styleState.isMobile && t('历史记录')}
                </Button>
              </Tooltip>
            </span>
          </Popover>
          {onNewSession && (
            <Tooltip content={t('新对话')}>
              <Button
                icon={<MessageSquarePlus size={14} />}
                onClick={onNewSession}
                disabled={isGenerating || message.length === 0}
                theme='borderless'
                type='tertiary'
                size='small'
                className='!rounded-lg'
              >
                {!styleState.isMobile && t('新对话')}
              </Button>
            </Tooltip>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {message.length > 0 && (
            <Tooltip content={t('清空当前对话')}>
              <Button
                icon={<RotateCcw size={14} />}
                onClick={onClearMessages}
                disabled={isGenerating}
                theme='borderless'
                type='tertiary'
                size='small'
                className='!rounded-lg'
              />
            </Tooltip>
          )}
          <Button
            icon={<Bug size={14} />}
            onClick={onToggleDebugPanel}
            theme={showDebugPanel ? 'light' : 'borderless'}
            type={showDebugPanel ? 'primary' : 'tertiary'}
            size='small'
            className='!rounded-lg'
          >
            {!styleState.isMobile && (showDebugPanel ? t('隐藏调试') : t('调试'))}
          </Button>
          <Button
            icon={<SlidersHorizontal size={14} />}
            onClick={onToggleSettings}
            theme={showSettings ? 'light' : 'borderless'}
            type={showSettings ? 'primary' : 'tertiary'}
            size='small'
            className='!rounded-lg'
          >
            {!styleState.isMobile && (showSettings ? t('收起设置') : t('运行设置'))}
          </Button>
        </div>
      </header>

      {/* 对话流 - 1:1 ChatSession + ChatTurn */}
      <div className='ais-session'>
        <div
          ref={scrollerRef}
          className='ais-scroller'
          tabIndex={-1}
          onScroll={handleScroll}
        >
          {message.length === 0 ? (
            <section className='ais-zero'>
              <h3>
                {inputs.model
                  ? `开始使用 ${inputs.model}`
                  : t('AI 对话')}
              </h3>
              <p>{t('输入提示词开始对话，支持 Ctrl+V 粘贴图片。')}</p>
              <ul className='ais-starters'>
                {STARTERS.map((text, idx) => (
                  <li key={text} style={{ '--i': idx }}>
                    <button
                      type='button'
                      className='ais-starter-btn'
                      onClick={() => {
                        detachedRef.current = false;
                        onMessageSend(text);
                      }}
                    >
                      {text}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <div className='ais-session-content'>
              {message.map((msg) => (
                <div key={msg.id} className='ais-turn'>
                  <div className='ais-turn-header'>
                    <span className='ais-author-label'>
                      {roleLabel(msg.role)}
                    </span>
                    <div className='ais-turn-actions'>
                      {renderChatBoxAction({ message: msg })}
                    </div>
                  </div>
                  <div className='ais-turn-body'>
                    {renderCustomChatContent({
                      message: msg,
                      className: '',
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {message.length > 0 && <div className='ais-bottom-fade' />}
      </div>

      {/* 底部输入框 - 1:1 PromptBox */}
      <div className='ais-prompt-wrap'>
        {/* 模型选择器 - 放在输入框外面右上角 */}
        <div className='ais-prompt-top'>
          <Select
            size='small'
            filter={selectFilter}
            position='topRight'
            placeholder={t('请选择模型')}
            value={selectedModel}
            optionList={models || []}
            onChange={(value) => onModelChange && onModelChange(value)}
            className='ais-model-pill'
          />
        </div>

        <div
          className='ais-prompt-box'
          onClick={() => textareaRef.current?.focus()}
          onPaste={handlePaste}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
        >
          {/* 待发送图片缩略图预览 */}
          {validImages.length > 0 && (
            <div
              className='ais-attach-strip'
              onClick={(e) => e.stopPropagation()}
            >
              {validImages.map((item) => (
                <div key={item.idx} className='ais-attach-thumb'>
                  <img src={item.url} alt='' />
                  {onRemoveImage && (
                    <button
                      type='button'
                      className='ais-attach-remove'
                      onClick={() => onRemoveImage(item.idx)}
                      title={t('移除图片')}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* 文本输入区 */}
          <textarea
            ref={textareaRef}
            className='ais-textarea'
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('输入提示词...')}
          />

          {/* 底部操作行 */}
          <div
            className='ais-prompt-footer'
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input
                ref={fileInputRef}
                type='file'
                accept='image/*'
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  readImageFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <Tooltip content={t('上传图片')}>
                <button
                  type='button'
                  className='ais-attach-btn'
                  onClick={() => fileInputRef.current?.click()}
                  title={t('上传图片')}
                >
                  <ImagePlus size={16} />
                </button>
              </Tooltip>
            </div>

            {isGenerating ? (
              <button
                type='button'
                className='ais-send-btn'
                onClick={onStopGenerator}
                title={t('停止生成')}
              >
                <Square size={12} fill='currentColor' />
              </button>
            ) : (
              <button
                type='button'
                className='ais-send-btn'
                disabled={!draft.trim() && validImages.length === 0}
                onClick={handleSend}
                title={t('发送')}
              >
                <ArrowUp size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatArea;
