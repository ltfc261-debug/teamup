export const APP_LOCALE = 'en-IN'
export const APP_TIME_ZONE = 'Asia/Kolkata'
export const APP_CURRENCY = 'INR'

const inrFormatter = new Intl.NumberFormat(APP_LOCALE, {
  style: 'currency',
  currency: APP_CURRENCY,
})

const usdLegacyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

export function formatCurrency(amount: number, currency: 'INR' | 'USD' = APP_CURRENCY): string {
  return currency === 'USD' ? usdLegacyFormatter.format(amount) : inrFormatter.format(amount)
}

export function formatPaise(amountPaise: number, currency: 'INR' | 'USD' = APP_CURRENCY): string {
  if (!Number.isSafeInteger(amountPaise)) {
    throw new RangeError('Monetary amount in paise must be a safe integer.')
  }
  return formatCurrency(amountPaise / 100, currency)
}

export function rupeesToPaise(amountRupees: number): number {
  if (!Number.isFinite(amountRupees)) {
    throw new RangeError('Monetary amount must be finite.')
  }
  const paise = Math.round(amountRupees * 100)
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError('Monetary amount exceeds the safe paise range.')
  }
  return paise
}

export function paiseToRupees(amountPaise: number): number {
  if (!Number.isSafeInteger(amountPaise)) {
    throw new RangeError('Monetary amount in paise must be a safe integer.')
  }
  return amountPaise / 100
}

export function sumPaise(amountsRupees: number[]): number {
  return amountsRupees.reduce((sum, amount) => {
    const total = sum + rupeesToPaise(amount)
    if (!Number.isSafeInteger(total)) {
      throw new RangeError('Total exceeds the safe paise range.')
    }
    return total
  }, 0)
}

export function formatDate(
  value: string | Date,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' },
): string {
  const date = value instanceof Date ? value : parseDate(value)
  if (!date || Number.isNaN(date.getTime())) return 'Not available'
  return new Intl.DateTimeFormat(APP_LOCALE, { ...options, timeZone: APP_TIME_ZONE }).format(date)
}

export function formatTime(value: string): string {
  const [hours, minutes] = value.split(':').map(Number)
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return value
  const date = new Date(Date.UTC(2020, 0, 1, hours, minutes))
  return new Intl.DateTimeFormat(APP_LOCALE, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(date)
}

export function dateInAppTimeZone(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function parseDate(value: string): Date | null {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (dateOnly) {
    return new Date(`${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}T12:00:00+05:30`)
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}
