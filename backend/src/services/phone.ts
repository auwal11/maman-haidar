import { parsePhoneNumberFromString } from 'libphonenumber-js'

export function normalizeWhatsAppNumber(input: string): string | null {
  const value = input.trim()
  if (!value || value.length > 40) return null
  if (!value.startsWith('+') && !/^[0-9\s().-]+$/.test(value)) return null

  const parsed = value.startsWith('+')
    ? parsePhoneNumberFromString(value)
    : parsePhoneNumberFromString(value, 'NG')

  return parsed?.isValid() ? parsed.number : null
}
