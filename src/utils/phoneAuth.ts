const ARABIC_DIGITS_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
}

export function normalizePhone(raw: string): string {
  const latinized = raw
    .trim()
    .replace(/[٠-٩۰-۹]/g, (d) => ARABIC_DIGITS_MAP[d] ?? d)

  // Strip spaces, dashes, parentheses, and leading +
  let digits = latinized.replace(/[\s\-().+]/g, '')

  // Normalize Egyptian international prefix (+20 / 0020) to local 01...
  if (digits.startsWith('0020') && digits.length >= 13) {
    digits = '0' + digits.slice(4)
  } else if (digits.startsWith('20') && digits.length === 12 && digits[2] === '1') {
    digits = '0' + digits.slice(2)
  }

  return digits
}

export interface PhoneValidationResult {
  valid: boolean
  normalized: string
  error?: string
}

/**
 * Validates Egyptian & Arab mobile number formats with friendly Arabic error messages.
 */
export function validateArabPhone(rawPhone: string): PhoneValidationResult {
  const normalized = normalizePhone(rawPhone)

  if (!normalized) {
    return { valid: false, normalized, error: 'يرجى إدخال رقم الموبايل' }
  }

  if (!/^\d+$/.test(normalized)) {
    return { valid: false, normalized, error: 'رقم الموبايل يجب أن يحتوي على أرقام فقط' }
  }

  // Egyptian mobile numbers: 010, 011, 012, 015 + 8 digits (11 digits total)
  if (normalized.startsWith('01')) {
    if (!/^01[0125]\d{8}$/.test(normalized)) {
      return {
        valid: false,
        normalized,
        error: 'رقم الموبايل المصري غير صحيح (مثال: 01012345678 — 11 رقماً يبدأ بـ 010 أو 011 أو 012 أو 015)',
      }
    }
    return { valid: true, normalized }
  }

  // Saudi / Gulf / Arab mobile numbers (e.g. 05xxxxxxxx or country-prefixed 9-14 digits)
  if (normalized.length < 9 || normalized.length > 15) {
    return {
      valid: false,
      normalized,
      error: 'يرجى إدخال رقم موبايل صحيح (من 9 إلى 15 رقماً)',
    }
  }

  return { valid: true, normalized }
}

export function phoneToSirajEmail(normalizedPhone: string): string {
  return `${normalizedPhone}@siraj.local`
}
