const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const SCALES = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ'];

function readThreeDigits(num: number, showZeroHundred: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const ones = num % 10;
  const parts: string[] = [];

  if (hundreds > 0 || showZeroHundred) {
    parts.push(`${DIGITS[hundreds]} trăm`);
  }

  if (tens > 1) {
    parts.push(`${DIGITS[tens]} mươi`);
    if (ones === 1) parts.push('mốt');
    else if (ones === 4) parts.push('tư');
    else if (ones === 5) parts.push('lăm');
    else if (ones > 0) parts.push(DIGITS[ones]);
  } else if (tens === 1) {
    parts.push('mười');
    if (ones === 5) parts.push('lăm');
    else if (ones > 0) parts.push(DIGITS[ones]);
  } else if (ones > 0) {
    if (hundreds > 0 || showZeroHundred) parts.push('lẻ');
    parts.push(DIGITS[ones]);
  }

  return parts.join(' ').trim();
}

/**
 * Đọc số tiền VNĐ thành chữ tiếng Việt chuẩn chứng từ kế toán (Mẫu 01-VT).
 */
export function numberToVietnameseCurrency(amount: number): string {
  const rounded = Math.round(Number(amount) || 0);
  if (rounded === 0) return 'Không đồng chẵn.';

  const isNegative = rounded < 0;
  let remaining = Math.abs(rounded);
  const groups: number[] = [];

  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const val = groups[i];
    if (val === 0) continue;
    const showZeroHundred = i < groups.length - 1;
    const chunk = readThreeDigits(val, showZeroHundred);
    if (chunk) {
      words.push(`${chunk}${SCALES[i] ?? ''}`);
    }
  }

  const joined = words.join(' ').replace(/\s+/g, ' ').trim();
  const sentence = (isNegative ? 'âm ' : '') + joined + ' đồng chẵn.';
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
