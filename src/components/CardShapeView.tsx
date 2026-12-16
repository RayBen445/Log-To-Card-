import React from 'react';
import { CardShapeElement } from '../types/card';

export const CardShapeView: React.FC<{ shape: CardShapeElement; order?: number }> = ({ shape, order = 0 }) => {
  const stroke = shape.borderWidth > 0 ? shape.borderColor : 'none';
  const strokeWidth = shape.borderWidth > 0 ? shape.borderWidth * 0.8 : 0;
  const dashArray = shape.borderStyle === 'dashed' ? '8 5' : undefined;
  return (
    <div
      className="pointer-events-none absolute"
      style={{
        left: `${shape.x}%`,
        top: `${shape.y}%`,
        width: `${shape.width}%`,
        height: `${shape.height}%`,
        transform: `translate(-50%, -50%) rotate(${shape.rotation}deg)`,
        opacity: shape.opacity,
        zIndex: 5 + order,
      }}
    >
      {shape.type === 'rectangle' || shape.type === 'rounded-rectangle' || shape.type === 'circle' ? (
        <div
          className="h-full w-full"
          style={{
            backgroundColor: shape.fillColor,
            border: shape.borderWidth ? `${shape.borderWidth * 0.1}cqw ${shape.borderStyle} ${shape.borderColor}` : undefined,
            borderRadius: shape.type === 'circle' ? '50%' : shape.type === 'rounded-rectangle' ? '18%' : 0,
          }}
        />
      ) : (
        <svg className="h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {shape.type === 'line' && (
            <line x1="0" y1="50" x2="100" y2="50" stroke={shape.borderWidth ? shape.borderColor : shape.fillColor} strokeWidth={Math.max(3, shape.borderWidth * 2)} strokeDasharray={dashArray} />
          )}
          {shape.type === 'star' && (
            <polygon points="50,3 61,37 97,37 68,58 79,94 50,72 21,94 32,58 3,37 39,37" fill={shape.fillColor} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dashArray} strokeLinejoin="round" />
          )}
          {shape.type === 'triangle' && (
            <polygon points="50,5 96,94 4,94" fill={shape.fillColor} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dashArray} strokeLinejoin="round" />
          )}
          {shape.type === 'heart' && (
            <path d="M50 91 12 54C-8 30 18 2 41 20L50 29 59 20C82 2 108 30 88 54Z" fill={shape.fillColor} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dashArray} strokeLinejoin="round" />
          )}
          {shape.type === 'sparkle' && (
            <path d="M50 2 61 38 98 50 61 62 50 98 39 62 2 50 39 38Z" fill={shape.fillColor} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dashArray} strokeLinejoin="round" />
          )}
        </svg>
      )}
    </div>
  );
};
