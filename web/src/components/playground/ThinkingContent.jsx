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

import React, { useEffect, useRef } from 'react';
import { Typography } from '@douyinfe/semi-ui';
import MarkdownRenderer from '../common/markdown/MarkdownRenderer';
import { ChevronRight, Sparkles, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ThinkingContent = ({
  message,
  finalExtractedThinkingContent,
  thinkingSource,
  styleState,
  onToggleReasoningExpansion,
}) => {
  const { t } = useTranslation();
  const scrollRef = useRef(null);
  const lastContentRef = useRef('');

  const isThinkingStatus =
    message.status === 'loading' || message.status === 'incomplete';
  const headerText =
    isThinkingStatus && !message.isThinkingComplete
      ? t('思考中...')
      : t('思考过程');

  useEffect(() => {
    if (
      scrollRef.current &&
      finalExtractedThinkingContent &&
      message.isReasoningExpanded
    ) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [finalExtractedThinkingContent, message.isReasoningExpanded]);

  useEffect(() => {
    if (!isThinkingStatus) {
      lastContentRef.current = '';
    }
  }, [isThinkingStatus]);

  if (!finalExtractedThinkingContent) return null;

  let prevLength = 0;
  if (isThinkingStatus && lastContentRef.current) {
    if (finalExtractedThinkingContent.startsWith(lastContentRef.current)) {
      prevLength = lastContentRef.current.length;
    }
  }

  if (isThinkingStatus) {
    lastContentRef.current = finalExtractedThinkingContent;
  }

  return (
    <div
      className='rounded-xl mb-2.5 overflow-hidden'
      style={{
        border: '1px solid var(--semi-color-border)',
        background: 'var(--semi-color-bg-1)',
        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
      }}
    >
      <div
        className='flex items-center justify-between px-3.5 py-2.5 cursor-pointer transition-colors'
        style={{
          minHeight: 40,
          background: 'transparent',
        }}
        onClick={() => onToggleReasoningExpansion(message.id)}
      >
        <div className='flex items-center gap-2'>
          {isThinkingStatus && !message.isThinkingComplete ? (
            <Loader2
              size={15}
              className='animate-spin'
              style={{ color: '#2483e2' }}
            />
          ) : (
            <Sparkles size={15} style={{ color: '#2483e2' }} />
          )}
          <Typography.Text
            strong
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--semi-color-text-0)',
            }}
          >
            {headerText}
          </Typography.Text>
          {thinkingSource && (
            <Typography.Text
              type='tertiary'
              style={{ fontSize: 12 }}
              className='hidden sm:inline'
            >
              · {thinkingSource}
            </Typography.Text>
          )}
        </div>
        <div className='flex items-center gap-2'>
          <ChevronRight
            size={16}
            style={{
              color: 'var(--semi-color-text-2)',
              transform: message.isReasoningExpanded
                ? 'rotate(90deg)'
                : 'rotate(0deg)',
              transition: 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateRows: message.isReasoningExpanded ? '1fr' : '0fr',
          opacity: message.isReasoningExpanded ? 1 : 0,
          borderTop: message.isReasoningExpanded
            ? '1px solid var(--semi-color-border)'
            : '1px solid transparent',
          transition:
            'grid-template-rows 0.32s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease, border-color 0.25s ease',
        }}
      >
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          <div className='px-4 py-3'>
            <div
              ref={scrollRef}
              className='overflow-x-auto overflow-y-auto thinking-content-scroll'
              style={{
                maxHeight: '220px',
                scrollbarWidth: 'thin',
                scrollbarColor: 'rgba(128, 128, 128, 0.35) transparent',
              }}
            >
              <div
                className='prose prose-xs sm:prose-sm max-w-none text-xs sm:text-sm'
                style={{ color: 'var(--semi-color-text-1)' }}
              >
                <MarkdownRenderer
                  content={finalExtractedThinkingContent}
                  className=''
                  animated={isThinkingStatus}
                  previousContentLength={prevLength}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThinkingContent;
