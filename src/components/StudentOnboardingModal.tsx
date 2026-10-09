import React from 'react';
import { ActivationKeyModal } from './ActivationKeyModal';

interface StudentOnboardingModalProps {
  isOpen: boolean;
  onComplete?: () => void;
  onOpenAdModal?: () => void;
  onOpenAdminPortal?: () => void;
}

export const StudentOnboardingModal: React.FC<StudentOnboardingModalProps> = ({
  isOpen,
  onComplete,
  onOpenAdModal,
  onOpenAdminPortal
}) => {
  if (!isOpen) return null;

  return (
    <ActivationKeyModal
      isOpen={isOpen}
      onComplete={onComplete}
      onOpenAdModal={onOpenAdModal}
      onOpenAdminPortal={onOpenAdminPortal}
      isGate={true}
    />
  );
};
