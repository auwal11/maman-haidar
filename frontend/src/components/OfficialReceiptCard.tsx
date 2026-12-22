import { useEffect, useRef, useState } from 'react'
import type { OfficialReceiptSnapshot } from '../lib/api'
import { BrandMark } from './BrandMark'
import { Button } from './ui'

type Props = { receipt: OfficialReceiptSnapshot; locale: 'en' | 'ha'; compact?: boolean }
type Style = 'obsidian' | 'paper'
type ReceiptLabels = { [Key in keyof typeof copy.en]: string }

const copy = {
  en: { official: 'OFFICIAL DIGITAL RECEIPT', verified: 'VERIFIED PAID', payout: 'SELL PAYOUT', delivery: 'BUY DELIVERY', full: 'View Full Receipt', view: 'View Receipt', download: 'Download PNG', share: 'Share to WhatsApp', mask: 'Mask details', show: 'Show full details', close: 'Close receipt', issued: 'Issued', asset: 'Token & quantity', rate: 'Agreed rate', agreed: 'Agreed total', actual: 'Actual amount paid / received', bank: 'Bank details', wallet: 'Assigned wallet', destination: 'Receiving wallet note', note: 'Payment note', paid: 'PAID', orderId: 'Order ID', obsidian: 'Obsidian Card', paper: 'Crisp Paper', businessLine: 'CRYPTO EXCHANGE' },
  ha: { official: 'RASITIN BIYA NA DIJITAL', verified: 'AN TABBATAR AN BIYA', payout: 'BIYAN SAYARWA', delivery: 'ISAR DA SAYE', full: 'Duba cikakken rasiti', view: 'Duba rasiti', download: 'Sauke PNG', share: 'Aika zuwa WhatsApp', mask: 'Ɓoye bayanai', show: 'Duba cikakkun bayanai', close: 'Rufe rasiti', issued: 'Ranar bayarwa', asset: 'Alama da adadi', rate: 'Farashin da aka amince', agreed: 'Jimillar da aka amince', actual: 'Ainihin kuɗin da aka biya / karɓa', bank: 'Bayanan banki', wallet: 'Walat ɗin da aka ware', destination: 'Bayanin walat mai karɓa', note: 'Bayanin biya', paid: 'AN BIYA', orderId: 'Lambar oda', obsidian: 'Katin Obsidian', paper: 'Takarda mai tsabta', businessLine: 'Musayar Crypto' },
} as const

function formatNgn(value: string) {
  const number = Number(value)
  return Number.isFinite(number) ? `₦${number.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `₦${value}`
}
function formatDate(value: string, locale: Props['locale']) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(locale === 'ha' ? 'ha-NG' : 'en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(date)
}
function maskAccount(value: string) { return value.length <= 4 ? value : `${'*'.repeat(Math.min(8, value.length - 4))}${value.slice(-4)}` }
function maskWallet(value: string) { return value.length <= 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : `${value.slice(0, 6)}…${value.slice(-6)}` }
function wrapCanvasText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  const lines: string[] = []
  let line = ''
  for (const word of value.split(/\s+/)) {
    let segment = ''
    const segments: string[] = []
    for (const character of word) {
      if (segment && context.measureText(segment + character).width > maxWidth) { segments.push(segment); segment = character }
      else segment += character
    }
    if (segment) segments.push(segment)
    for (const part of segments) {
      const candidate = line ? `${line} ${part}` : part
      if (line && context.measureText(candidate).width > maxWidth) { lines.push(line); line = part }
      else line = candidate
    }
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

function drawReceiptBrandMark(context: CanvasRenderingContext2D, x: number, y: number, scale: number, colors: { markOutline: string; markInk: string; gold: string }) {
  context.save()
  context.translate(x, y)
  context.scale(scale, scale)
  context.strokeStyle = colors.markOutline
  context.lineWidth = 1.8
  context.lineJoin = 'miter'
  context.beginPath()
  context.moveTo(24, 3.5); context.lineTo(41.5, 13.75); context.lineTo(41.5, 34.25); context.lineTo(24, 44.5); context.lineTo(6.5, 34.25); context.lineTo(6.5, 13.75); context.closePath()
  context.stroke()
  context.strokeStyle = colors.markInk
  context.lineWidth = 2.8
  context.lineCap = 'square'
  context.beginPath()
  context.moveTo(12, 34); context.lineTo(12, 14); context.lineTo(20, 25); context.lineTo(28, 14); context.lineTo(28, 34)
  context.moveTo(32, 14); context.lineTo(32, 34); context.moveTo(32, 24); context.lineTo(39, 24); context.moveTo(39, 14); context.lineTo(39, 34)
  context.stroke()
  context.strokeStyle = colors.gold
  context.lineWidth = 2.6
  context.beginPath()
  context.moveTo(17.5, 27.5); context.lineTo(23, 32); context.lineTo(34, 21)
  context.stroke()
  context.restore()
}

function renderReceipt(receipt: OfficialReceiptSnapshot, style: Style, masked: boolean, labels: ReceiptLabels, locale: Props['locale']) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 1600
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  const dark = style === 'obsidian'
  const colors = dark ? { bg: '#0E131B', panel: '#151C26', text: '#F8FAFC', muted: '#A6B0BF', gold: '#F5A623', goldText: '#F5A623', green: '#10B981', markOutline: '#F5A623', markInk: '#F8FAFC' } : { bg: '#F8F9FB', panel: '#FFFFFF', text: '#0F172A', muted: '#5B6472', gold: '#F5A623', goldText: '#9A5300', green: '#10B981', markOutline: '#0F172A', markInk: '#0F172A' }
  context.fillStyle = colors.bg; context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = colors.panel; context.beginPath(); context.roundRect(52, 52, 1096, 1496, 40); context.fill()
  context.strokeStyle = dark ? '#263140' : '#E5E7EB'; context.lineWidth = 2; context.stroke()
  context.strokeStyle = colors.gold; context.lineWidth = 8; context.beginPath(); context.moveTo(104, 136); context.lineTo(1096, 136); context.stroke()
  drawReceiptBrandMark(context, 100, 64, 1.2, colors)
  context.fillStyle = colors.text; context.font = '700 34px Inter, sans-serif'; context.fillText('MAMAN HAIDAR', 224, 94)
  context.fillStyle = colors.muted; context.font = '500 22px Inter, sans-serif'; context.fillText(labels.businessLine, 224, 126)
  context.strokeStyle = colors.green; context.lineWidth = 4; context.beginPath(); context.arc(1008, 104, 70, 0, Math.PI * 2); context.stroke()
  context.fillStyle = colors.green; context.font = '700 18px Inter, sans-serif'; context.textAlign = 'center'; context.fillText(labels.verified, 1008, 110); context.textAlign = 'left'
  context.fillStyle = colors.goldText; context.font = '700 20px Inter, sans-serif'; context.fillText(receipt.type === 'SELL' ? labels.payout : labels.delivery, 104, 220)
  context.fillStyle = colors.text; context.font = '700 46px Inter, sans-serif'; context.fillText(labels.official, 104, 286)
  context.fillStyle = colors.muted; context.font = '500 24px "JetBrains Mono", monospace'; context.fillText(receipt.receiptNumber, 104, 332)
  context.fillStyle = colors.green; context.beginPath(); context.roundRect(920, 242, 176, 54, 27); context.fill()
  context.fillStyle = '#0E131B'; context.font = '700 20px Inter, sans-serif'; context.textAlign = 'center'; context.fillText(labels.paid, 1008, 278); context.textAlign = 'left'
  const rows: Array<[string, string]> = [
    [labels.issued, `${formatDate(receipt.issuedAt, locale)} WAT`],
    [labels.orderId, receipt.orderCode],
    [labels.asset, `${receipt.assetName} · ${receipt.assetSymbol} · ${receipt.quantity}`],
    [labels.rate, `${formatNgn(receipt.agreedUnitRateNgn)} / ${receipt.assetSymbol}`],
    [labels.agreed, formatNgn(receipt.agreedTotalNgn)],
  ]
  let y = 414
  for (const [label, value] of rows) {
    context.fillStyle = colors.muted; context.font = '500 22px Inter, sans-serif'; context.fillText(label.toUpperCase(), 104, y)
    context.fillStyle = colors.text; context.font = '600 28px Inter, sans-serif'
    const lines = wrapCanvasText(context, value, 992)
    lines.forEach((line, index) => context.fillText(line, 104, y + 42 + index * 30))
    const rowHeight = 56 + Math.max(0, lines.length - 1) * 30
    context.strokeStyle = dark ? '#263140' : '#E5E7EB'; context.lineWidth = 2; context.beginPath(); context.moveTo(104, y + rowHeight); context.lineTo(1096, y + rowHeight); context.stroke()
    y += rowHeight + 42
  }
  context.fillStyle = dark ? '#123329' : '#E8F7F1'; context.beginPath(); context.roundRect(92, y + 8, 1016, 132, 22); context.fill()
  context.fillStyle = colors.muted; context.font = '600 21px Inter, sans-serif'; context.fillText(labels.actual.toUpperCase(), 124, y + 56)
  context.fillStyle = colors.green; context.font = '700 42px "JetBrains Mono", monospace'; context.fillText(formatNgn(receipt.actualCompletedTotalNgn), 124, y + 112)
  y += 190
  const details = receipt.type === 'SELL' ? [
    [labels.bank, receipt.payoutBank ? `${receipt.payoutBank.bankName} · ${receipt.payoutBank.accountName} · ${masked ? maskAccount(receipt.payoutBank.accountNumber) : receipt.payoutBank.accountNumber}` : ''],
    [labels.wallet, receipt.assignedWallet ? `${receipt.assignedWallet.label} · ${masked ? maskWallet(receipt.assignedWallet.address) : receipt.assignedWallet.address}` : ''],
  ] : [
    [labels.bank, receipt.assignedBank ? `${receipt.assignedBank.bankName} · ${receipt.assignedBank.accountName} · ${masked ? maskAccount(receipt.assignedBank.accountNumber) : receipt.assignedBank.accountNumber}` : ''],
    ...(receipt.destinationNote ? [[labels.destination, receipt.destinationNote] as [string, string]] : []),
  ]
  for (const [label, value] of details) {
    context.fillStyle = colors.muted; context.font = '500 21px Inter, sans-serif'; context.fillText(label.toUpperCase(), 104, y)
    context.fillStyle = colors.text; context.font = '600 24px Inter, sans-serif'
    const lines = wrapCanvasText(context, value, 992)
    lines.forEach((line, index) => context.fillText(line, 104, y + 38 + index * 30))
    y += 54 + lines.length * 30
  }
  if (receipt.paymentNote) {
    context.fillStyle = colors.muted; context.font = '500 21px Inter, sans-serif'; context.fillText(labels.note.toUpperCase(), 104, y)
    context.fillStyle = colors.text; context.font = '500 22px Inter, sans-serif'
    const lines = wrapCanvasText(context, receipt.paymentNote.slice(0, 240), 992)
    lines.slice(0, 3).forEach((line, index) => context.fillText(line, 104, y + 36 + index * 28))
  }
  context.fillStyle = colors.muted; context.font = '500 18px Inter, sans-serif'; context.textAlign = 'center'; context.fillText(`MAMAN HAIDAR · ${labels.businessLine}`, 600, 1480)
  return canvas
}

export function OfficialReceiptCard({ receipt, locale, compact = false }: Props) {
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState<Style>('obsidian')
  const [masked, setMasked] = useState(true)
  const [busy, setBusy] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const labels = copy[locale]
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus({ preventScroll: true })
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') { setOpen(false); return }
      if (event.key !== 'Tab') return
      const items = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      if (!items?.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => { window.removeEventListener('keydown', handleKeyDown); triggerRef.current?.focus({ preventScroll: true }) }
  }, [open])
  const fileName = `MAMAN-HAIDAR-${receipt.orderCode}.png`
  function getBlob() {
    const canvas = renderReceipt(receipt, style, masked, labels, locale)
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not export receipt')), 'image/png'))
  }
  async function download() {
    setBusy(true)
    try { const blob = await getBlob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
    finally { setBusy(false) }
  }
  async function share() {
    setBusy(true)
    try {
      const blob = await getBlob()
      const file = new File([blob], fileName, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] }) && navigator.share) await navigator.share({ files: [file], title: labels.official, text: `${labels.official} · ${receipt.receiptNumber}` })
      else { const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); window.open(`https://wa.me/?text=${encodeURIComponent(`${labels.official} · ${receipt.receiptNumber} · ${receipt.orderCode}`)}`, '_blank', 'noopener,noreferrer') }
    } finally { setBusy(false) }
  }
  return <>
    {compact ? <button ref={triggerRef} className="receipt-compact-link" type="button" onClick={() => setOpen(true)}>{labels.view} <span aria-hidden="true">→</span></button> : <button ref={triggerRef} className="official-receipt-card" type="button" onClick={() => setOpen(true)} aria-label={`${labels.full}: ${receipt.receiptNumber}`}>
      <span className="receipt-card-brand"><BrandMark className="receipt-emblem" /><span><strong>MAMAN HAIDAR</strong><small>{labels.businessLine}</small></span><span className="receipt-verified-mark">✓</span></span>
      <span className="receipt-card-tag">{receipt.type === 'SELL' ? labels.payout : labels.delivery}</span>
      <strong className="receipt-card-amount">{formatNgn(receipt.actualCompletedTotalNgn)}</strong>
      <span className="receipt-card-meta"><span>{receipt.assetSymbol} · {receipt.quantity}</span><span className="mono">{receipt.receiptNumber}</span></span>
      <span className="receipt-view-link">{labels.full} →</span>
    </button>}
    {open && <div className="receipt-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}><section ref={dialogRef} className={`receipt-modal receipt-${style}`} role="dialog" aria-modal="true" aria-labelledby="receipt-title">
      <header className="receipt-modal-header"><div><BrandMark className="receipt-emblem" /><span><strong>MAMAN HAIDAR</strong><small>{labels.businessLine}</small></span></div><button ref={closeRef} className="receipt-close" type="button" onClick={() => setOpen(false)} aria-label={labels.close}>×</button></header>
      <div className="receipt-seal"><span className="receipt-verified-mark">✓</span><strong>{labels.verified}</strong></div>
      <p className="receipt-card-tag">{receipt.type === 'SELL' ? labels.payout : labels.delivery}</p><h2 id="receipt-title">{labels.official}</h2><p className="receipt-number mono">{receipt.receiptNumber}</p>
      <dl className="receipt-details">
        <div><dt>{labels.issued}</dt><dd>{formatDate(receipt.issuedAt, locale)} WAT</dd></div><div><dt>{labels.orderId}</dt><dd className="mono">{receipt.orderCode}</dd></div><div><dt>{labels.asset}</dt><dd>{receipt.assetName} · {receipt.assetSymbol} · <span className="mono">{receipt.quantity}</span></dd></div><div><dt>{labels.rate}</dt><dd className="mono">{formatNgn(receipt.agreedUnitRateNgn)} / {receipt.assetSymbol}</dd></div><div><dt>{labels.agreed}</dt><dd className="mono">{formatNgn(receipt.agreedTotalNgn)}</dd></div><div className="receipt-actual"><dt>{labels.actual}</dt><dd className="mono">{formatNgn(receipt.actualCompletedTotalNgn)}</dd></div>
        {receipt.type === 'SELL' && receipt.payoutBank && <div><dt>{labels.bank}</dt><dd>{receipt.payoutBank.bankName}<br />{receipt.payoutBank.accountName}<br /><span className="mono">{masked ? maskAccount(receipt.payoutBank.accountNumber) : receipt.payoutBank.accountNumber}</span></dd></div>}
        {receipt.type === 'SELL' && receipt.assignedWallet && <div><dt>{labels.wallet}</dt><dd>{receipt.assignedWallet.label}<br /><span className="mono">{masked ? maskWallet(receipt.assignedWallet.address) : receipt.assignedWallet.address}</span></dd></div>}
        {receipt.type === 'BUY' && receipt.assignedBank && <div><dt>{labels.bank}</dt><dd>{receipt.assignedBank.bankName}<br />{receipt.assignedBank.accountName}<br /><span className="mono">{masked ? maskAccount(receipt.assignedBank.accountNumber) : receipt.assignedBank.accountNumber}</span></dd></div>}
        {receipt.destinationNote && <div><dt>{labels.destination}</dt><dd>{receipt.destinationNote}</dd></div>}{receipt.paymentNote && <div><dt>{labels.note}</dt><dd>{receipt.paymentNote}</dd></div>}
      </dl>
      <div className="receipt-style-switch" role="group" aria-label={locale === 'en' ? 'Receipt style' : 'Salon rasiti'}><button type="button" aria-pressed={style === 'obsidian'} className={style === 'obsidian' ? 'selected' : ''} onClick={() => setStyle('obsidian')}>{labels.obsidian}</button><button type="button" aria-pressed={style === 'paper'} className={style === 'paper' ? 'selected' : ''} onClick={() => setStyle('paper')}>{labels.paper}</button></div>
      <button className="receipt-mask-toggle" type="button" aria-pressed={masked} onClick={() => setMasked((value) => !value)}>{masked ? labels.show : labels.mask}</button>
      <div className="receipt-actions"><Button busy={busy} busyLabel={labels.download} onClick={() => void download()}>{labels.download}</Button><Button variant="outline" disabled={busy} onClick={() => void share()}>{labels.share}</Button></div>
    </section></div>}
  </>
}
