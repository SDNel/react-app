export function fmtNum(x: number) {
  const v = Math.abs(x) < 1e-12 ? 0 : x
  return Number(v).toFixed(3).replace(/\.0+$/, '').replace(/(\.[1-9]*)0+$/, '$1')
}

// Descending coefficients → TeX expression, e.g., ax^2 + bx + c
export function texFromDesc(desc: number[]): string {
  const n = desc.length - 1
  if (n < 0) return '0'
  const parts: { sign: string, term: string, neg: boolean }[] = []
  for (let i = 0; i <= n; i++) {
    const c = desc[i]
    if (Math.abs(c) < 1e-12) continue
    const p = n - i
    const sign = c >= 0 ? '+' : '-'
    const mag = Math.abs(c)
    let term = ''
    if (p === 0) {
      term = fmtNum(mag)
    } else if (p === 1) {
      const coef = Math.abs(mag - 1) < 1e-12 ? '' : fmtNum(mag)
      term = coef ? `${coef}x` : `x`
    } else {
      const coef = Math.abs(mag - 1) < 1e-12 ? '' : fmtNum(mag)
      term = coef ? `${coef}x^{${p}}` : `x^{${p}}`
    }
    parts.push({ sign, term, neg: c < 0 })
  }
  if (!parts.length) return '0'
  const first = parts[0]
  let out = first.neg ? `-${first.term}` : first.term
  for (let i = 1; i < parts.length; i++) out += ` ${parts[i].sign} ${parts[i].term}`
  return out
}

export function plainToTeX(s: string): string {
  if (!s) return s
  const mapSup: Record<string,string> = { '⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-' }
  let out = s.replace(/√(\d+)/g, (_m, n) => `\\sqrt{${n}}`)
  out = out.replace(/\s·\s/g, ' \\cdot ')
  out = out.replace(/x\^(\-?\d+)/g, (_m, p1) => `x^{${p1}}`)
  out = out.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, seq => `^{${seq.split('').map(ch=>mapSup[ch]||'').join('')}}`)
  out = out.replace(/x²/g,'x^{2}').replace(/x³/g,'x^{3}')
  return out
}

