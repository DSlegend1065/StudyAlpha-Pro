import React from 'react';
import { useStudy } from '../context/StudyContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
}

/**
 * Clean Static Background Layer
 * - In Varom UI: steady light surface (#ECF4FC) with zero animated color-changing effects
 * - In Old UI: classic dark obsidian backdrop (#050811)
 */
export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = () => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none ${
        isOldUi ? 'bg-[#050811]' : 'bg-[#ECF4FC]'
      }`}
      style={{ contain: 'strict' }}
    />
  );
};
