import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './modal';
import { Button } from './button';

export const ConfirmDeleteModal = ({ isOpen, onClose, tenant, onConfirm }) => {
  const [isDeleting, setIsDeleting] = useState(false);

  if (!tenant) return null;

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onConfirm(tenant.id);
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Delete Tenant Organization"
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-900">
          <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold">Permanent Deletion Warning</p>
            <p className="text-rose-700 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-rose-950 font-bold underline">
                {tenant.name}
              </strong>
              ? All branches, customer installment records, and master tenant access will be permanently revoked.
            </p>
          </div>
        </div>

        <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 text-xs text-slate-600 space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-400">Tenant ID:</span>
            <span className="font-mono font-bold text-slate-800">{tenant.id}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Owner Email:</span>
            <span className="text-slate-800">{tenant.ownerEmail}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Subscription Plan:</span>
            <span className="font-semibold text-brand-600">{tenant.plan}</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose} disabled={isDeleting}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={handleDelete}
            isLoading={isDeleting}
          >
            Permanently Delete Tenant
          </Button>
        </div>
      </div>
    </Modal>
  );
};
