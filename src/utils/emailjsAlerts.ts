import emailjs from '@emailjs/browser';
import { getBrowserDeviceType, getOrGenerateMachineId } from './license';

export const EMAILJS_SERVICE_ID = 'service_16gnp2c';
export const EMAILJS_TEMPLATE_ID = 'template_mrn028p';
export const EMAILJS_PUBLIC_KEY = 'v8BInO-touv3IXEiD';
export const EMAILJS_ADMIN_TO_EMAIL = 'support@hisbveda.com, banwarshailendra@gmail.com';

let emailJsInitialized = false;

export function initEmailJsAlerts(): void {
  if (emailJsInitialized || typeof window === 'undefined') return;
  try {
    emailjs.init(EMAILJS_PUBLIC_KEY);
    emailJsInitialized = true;
  } catch {
    // Retry on next send attempt if init threw transiently
  }
}

// Initialize immediately on client load
if (typeof window !== 'undefined') {
  initEmailJsAlerts();
}

export function formatIstDateTime(epochMs?: number): string {
  const dt = new Date(typeof epochMs === 'number' && Number.isFinite(epochMs) ? epochMs : Date.now());
  try {
    return (
      dt.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }) + ' IST'
    );
  } catch {
    return `${dt.toISOString()} IST`;
  }
}

export interface EmailJsLeadAlertInput {
  user_name: string;
  business_name: string;
  mobile: string;
  email?: string;
  business_type?: string;
  city?: string;
  source?: string;
  device_type?: 'Mobile' | 'Desktop' | string;
  machine_id?: string;
  timestampMs?: number;
}

export interface EmailJsSendResult {
  success: boolean;
  status?: number;
  text?: string;
  timestamp?: string;
  error?: string;
}

export async function sendEmailJsLeadAlert(
  input: EmailJsLeadAlertInput
): Promise<EmailJsSendResult> {
  initEmailJsAlerts();

  const cleanMobileDigits = String(input.mobile || '').replace(/\D+/g, '').slice(-10);
  const formattedMobile = cleanMobileDigits.length === 10
    ? cleanMobileDigits
    : (String(input.mobile || '').trim() || 'Not provided');
  const istTimestamp = formatIstDateTime(input.timestampMs);

  const templateParams = {
    user_name: String(input.user_name || 'HisabVeda User').trim().slice(0, 120),
    business_name: String(input.business_name || 'HisabVeda ERP User').trim().slice(0, 160),
    mobile: formattedMobile,
    email: String(input.email || 'Not provided').trim().slice(0, 200),
    business_type: String(input.business_type || 'Not specified').trim().slice(0, 80),
    city: String(input.city || 'Not specified').trim().slice(0, 100),
    lead_source: String(input.source || 'App OTP Verification').trim().slice(0, 80),
    device_type: String(input.device_type || getBrowserDeviceType()).trim().slice(0, 30),
    machine_id: String(input.machine_id || getOrGenerateMachineId()).trim().slice(0, 100),
    timestamp: istTimestamp,
    to_email: EMAILJS_ADMIN_TO_EMAIL,
  };

  try {
    const response = await emailjs.send(
      EMAILJS_SERVICE_ID,
      EMAILJS_TEMPLATE_ID,
      templateParams
    );
    return {
      success: true,
      status: response.status,
      text: response.text,
      timestamp: istTimestamp,
    };
  } catch (err: any) {
    const errorMessage =
      err?.text ||
      err?.message ||
      (typeof err === 'string' ? err : 'EmailJS send failed.');
    return {
      success: false,
      error: errorMessage,
      timestamp: istTimestamp,
    };
  }
}

export async function sendTestEmailJsAlert(params?: {
  userName?: string;
  businessName?: string;
  mobile?: string;
}): Promise<EmailJsSendResult> {
  return sendEmailJsLeadAlert({
    user_name: params?.userName?.trim() || 'Shailendra Banwar (Test Alert)',
    business_name: params?.businessName?.trim() || 'HisabVeda ERP Live EmailJS Test',
    mobile: params?.mobile?.trim() || '8109955303',
    device_type: getBrowserDeviceType(),
    machine_id: getOrGenerateMachineId(),
    timestampMs: Date.now(),
  });
}
