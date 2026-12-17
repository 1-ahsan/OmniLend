import React, { useEffect, useId, useRef, useState } from 'react';
import { Building2, User, Mail, Phone, CreditCard, MapPin, Calendar, Check, AlertCircle } from 'lucide-react';
import { Modal } from '../../components/common/modal';
import { Input } from '../../components/common/input';
import { Button } from '../../components/common/button';
import { PACKAGE_PLANS } from '../../constants/addons';

const getDefaultDueDate = () => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split('T')[0];
};

const INITIAL_FORM = () => ({
  businessName: '',
  ownerName: '',
  ownerPhone: '',
  email: '',
  ownerCnic: '',
  headOfficeAddress: '',
  packageType: 'STANDARD',
  subscriptionDue: getDefaultDueDate(),
});

export const RegisterTenantModal = ({ isOpen, onClose, onRegister }) => {
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const formId = useId();
  const serverErrorRef = useRef(null);

  useEffect(() => {
    if (isOpen && serverError) {
      serverErrorRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, serverError]);

  const planOptions = Object.values(PACKAGE_PLANS);

  const validate = () => {
    const errs = {};
    if (!formData.businessName.trim() || formData.businessName.trim().length < 2) {
      errs.businessName = 'Business name must be at least 2 characters';
    }
    if (!formData.ownerName.trim() || formData.ownerName.trim().length < 3) {
      errs.ownerName = 'Owner name must be at least 3 characters';
    }
    if (!formData.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errs.email = 'Please provide a valid email address';
    }
    if (!formData.ownerPhone.trim() || !/^\+?[0-9]{10,15}$/.test(formData.ownerPhone.trim())) {
      errs.ownerPhone = 'Phone must be 10-15 digits (optional + prefix)';
    }
    if (!formData.ownerCnic.trim() || !/^\d{5}-\d{7}-\d{1}$/.test(formData.ownerCnic.trim())) {
      errs.ownerCnic = 'CNIC must follow XXXXX-XXXXXXX-X format';
    }
    if (!formData.headOfficeAddress.trim()) {
      errs.headOfficeAddress = 'Head office address is required';
    }
    if (!formData.subscriptionDue || Number.isNaN(Date.parse(formData.subscriptionDue))) {
      errs.subscriptionDue = 'Valid subscription due date is required';
    }

    setErrors(errs);
    return Object.keys(errs);
  };

  const handleChange = (e) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
    if (errors[id]) setErrors((prev) => ({ ...prev, [id]: null }));
    if (serverError) setServerError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const [firstInvalidField] = validate();
    if (firstInvalidField) {
      e.currentTarget.elements.namedItem(firstInvalidField)?.focus();
      return;
    }

    setIsSubmitting(true);
    setServerError('');
    try {
      await onRegister(formData);
      setFormData(INITIAL_FORM());
      onClose();
    } catch (err) {
      if (err.fieldErrors) {
        setErrors((prev) => ({ ...prev, ...err.fieldErrors }));
      }
      setServerError(err.message || 'Failed to register tenant.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const calculatedSlug = formData.businessName
    ? formData.businessName.toLowerCase().replace(/[^a-z0-9]/g, '') + '.omnilend.pk'
    : 'organization.omnilend.pk';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Register New Tenant Organization"
      maxWidth="max-w-2xl"
      footer={(
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} isLoading={isSubmitting}>
            Register Tenant
          </Button>
        </div>
      )}
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4 text-xs sm:text-sm">
        {serverError && (
          <div ref={serverErrorRef} role="alert" className="flex items-start gap-2.5 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{serverError}</span>
          </div>
        )}

        <Input
          id="businessName"
          label="Business / Organization Name"
          placeholder="e.g. Apex Electronics & Appliances"
          value={formData.businessName}
          onChange={handleChange}
          error={errors.businessName}
          startIcon={Building2}
          required
        />

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 font-medium">Auto-Provisioned Domain:</span>
          <span className="min-w-0 break-all font-mono font-bold text-brand-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
            https://{calculatedSlug}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="ownerName"
            label="Owner Full Name"
            placeholder="e.g. Tariq Mehmood"
            value={formData.ownerName}
            onChange={handleChange}
            error={errors.ownerName}
            startIcon={User}
            required
          />

          <Input
            id="email"
            type="email"
            label="Owner Email Address"
            placeholder="e.g. owner@organization.pk"
            value={formData.email}
            onChange={handleChange}
            error={errors.email}
            startIcon={Mail}
            required
          />

          <Input
            id="ownerPhone"
            label="Owner Phone Number"
            placeholder="e.g. +923001234567"
            value={formData.ownerPhone}
            onChange={handleChange}
            error={errors.ownerPhone}
            startIcon={Phone}
            required
          />

          <Input
            id="ownerCnic"
            label="Owner CNIC"
            placeholder="e.g. 35202-1234567-1"
            value={formData.ownerCnic}
            onChange={handleChange}
            error={errors.ownerCnic}
            startIcon={CreditCard}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <Input
              id="headOfficeAddress"
              label="Head Office Address"
              placeholder="e.g. Plot 14, Gulberg III, Lahore"
              value={formData.headOfficeAddress}
              onChange={handleChange}
              error={errors.headOfficeAddress}
              startIcon={MapPin}
              required
            />
          </div>

          <Input
            id="subscriptionDue"
            type="date"
            label="Subscription Due Date"
            value={formData.subscriptionDue}
            onChange={handleChange}
            error={errors.subscriptionDue}
            startIcon={Calendar}
            required
          />
        </div>

        {/* Plan Selection */}
        <div className="space-y-2 pt-2">
          <label className="block text-xs font-semibold text-slate-700">
            Select Subscription Package
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {planOptions.map((opt) => {
              const isSelected = formData.packageType === opt.id;
              return (
                <div
                  key={opt.id}
                  onClick={() => setFormData((prev) => ({ ...prev, packageType: opt.id }))}
                  className={`relative p-3.5 rounded-xl border-2 cursor-pointer transition-all ${isSelected
                      ? 'border-brand-600 bg-brand-50/40 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                >
                  {opt.popular && (
                    <span className="absolute -top-2.5 right-2 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-brand-600 text-white">
                      Popular
                    </span>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="font-space font-bold text-slate-900 text-xs">
                      {opt.name}
                    </span>
                    {isSelected && (
                      <span className="h-4 w-4 rounded-full bg-brand-600 text-white flex items-center justify-center">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <p className="font-extrabold text-brand-600 text-xs mt-1">
                    {opt.priceLabel}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                    {opt.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </form>
    </Modal>
  );
};
