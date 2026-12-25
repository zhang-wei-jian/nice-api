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

import React, { useRef, useEffect, useCallback } from 'react';
import { Toast, Select } from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';
import { selectFilter } from '../../helpers';
import { usePlayground } from '../../contexts/PlaygroundContext';

const CustomInputRender = (props) => {
  const { t } = useTranslation();
  const {
    onPasteImage,
    imageEnabled,
    models,
    selectedModel,
    onModelChange,
  } = usePlayground();
  const { detailProps } = props;
  const { clearContextNode, uploadNode, inputNode, sendNode, onClick } =
    detailProps;
  const containerRef = useRef(null);

  const handlePaste = useCallback(
    async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];

        if (item.type.indexOf('image') !== -1) {
          e.preventDefault();
          const file = item.getAsFile();

          if (file) {
            try {
              if (!imageEnabled) {
                Toast.warning({
                  content: t('请先在设置中启用图片功能'),
                  duration: 3,
                });
                return;
              }

              const reader = new FileReader();
              reader.onload = (event) => {
                const base64 = event.target.result;

                if (onPasteImage) {
                  onPasteImage(base64);
                  Toast.success({
                    content: t('图片已添加'),
                    duration: 2,
                  });
                } else {
                  Toast.error({
                    content: t('无法添加图片'),
                    duration: 2,
                  });
                }
              };
              reader.onerror = () => {
                console.error('Failed to read image file:', reader.error);
                Toast.error({
                  content: t('粘贴图片失败'),
                  duration: 2,
                });
              };
              reader.readAsDataURL(file);
            } catch (error) {
              console.error('Failed to paste image:', error);
              Toast.error({
                content: t('粘贴图片失败'),
                duration: 2,
              });
            }
          }
          break;
        }
      }
    },
    [onPasteImage, imageEnabled, t],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.addEventListener('paste', handlePaste);
    return () => {
      container.removeEventListener('paste', handlePaste);
    };
  }, [handlePaste]);

  // 清空按钮
  const styledClearNode = clearContextNode
    ? React.cloneElement(clearContextNode, {
        className: `!rounded-full hover:!bg-red-500/10 hover:!text-red-500 flex-shrink-0 transition-all ${clearContextNode.props.className || ''}`,
        style: {
          ...clearContextNode.props.style,
          width: '32px',
          height: '32px',
          minWidth: '32px',
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
          color: 'var(--semi-color-text-2)',
        },
      })
    : null;

  // 发送按钮
  const styledSendNode = React.cloneElement(sendNode, {
    className: `!rounded-full flex-shrink-0 transition-all ${sendNode.props.className || ''}`,
    style: {
      ...sendNode.props.style,
      width: '32px',
      height: '32px',
      minWidth: '32px',
      padding: 0,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--semi-color-text-0)',
      color: 'var(--semi-color-bg-0)',
    },
  });

  return (
    <div className='px-2 pb-3 pt-1 sm:px-4 sm:pb-4' ref={containerRef}>
      <div
        className='flex flex-col gap-1.5 px-3 py-2.5 rounded-[20px] transition-shadow'
        style={{
          border: '1px solid var(--semi-color-border)',
          background: 'var(--semi-color-bg-1)',
          boxShadow:
            '0 2px 6px rgba(27, 27, 30, 0.05), 0 0 1px rgba(27, 27, 30, 0.08)',
        }}
        onClick={onClick}
        title={t('支持 Ctrl+V 粘贴图片')}
      >
        <div
          className='flex justify-end'
          onClick={(e) => e.stopPropagation()}
        >
          <Select
            size='small'
            filter={selectFilter}
            position='topRight'
            placeholder={t('请选择模型')}
            value={selectedModel}
            optionList={models || []}
            onChange={(value) => onModelChange && onModelChange(value)}
            style={{
              width: 220,
              maxWidth: '100%',
              borderRadius: 999,
            }}
          />
        </div>
        <div className='flex items-center gap-2'>
          {/* 清空对话按钮 - 左边 */}
          {styledClearNode}
          <div className='flex-1'>{inputNode}</div>
          {/* 发送按钮 - 右边 */}
          {styledSendNode}
        </div>
      </div>
    </div>
  );
};

export default CustomInputRender;
