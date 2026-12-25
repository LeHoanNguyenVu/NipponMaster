export interface BankOption {
  code: string;
  shortName: string;
  name: string;
}

export const POPULAR_BANKS: BankOption[] = [
  { code: 'VCB', shortName: 'Vietcombank', name: 'TMCP Ngoại Thương VN' },
  { code: 'TCB', shortName: 'Techcombank', name: 'TMCP Kỹ Thương VN' },
  { code: 'MBBANK', shortName: 'MB Bank', name: 'TMCP Quân Đội' },
  { code: 'BIDV', shortName: 'BIDV', name: 'Đầu tư & Phát triển VN' },
  { code: 'VIETINBANK', shortName: 'VietinBank', name: 'TMCP Công Thương VN' },
  { code: 'ACB', shortName: 'ACB', name: 'TMCP Á Châu' },
  { code: 'VPBANK', shortName: 'VPBank', name: 'Việt Nam Thịnh Vượng' },
  { code: 'TPBANK', shortName: 'TPBank', name: 'TMCP Tiên Phong' },
  { code: 'SACOMBANK', shortName: 'Sacombank', name: 'Sài Gòn Thương Tín' },
  { code: 'AGRIBANK', shortName: 'Agribank', name: 'Nông nghiệp & PTNT VN' },
  { code: 'VIB', shortName: 'VIB', name: 'TMCP Quốc Tế VN' },
  { code: 'NCB', shortName: 'NCB', name: 'TMCP Quốc Dân' },
];

export function MoMoIcon({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-xl shadow-xs">
      <rect width="40" height="40" rx="10" fill="#A50064" />
      <text x="20" y="18" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="900" fontFamily="system-ui, sans-serif">
        mo
      </text>
      <text x="20" y="31" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="900" fontFamily="system-ui, sans-serif">
        mo
      </text>
    </svg>
  );
}

export function BankBrandIcon({ code, size = 34 }: { code: string; size?: number }) {
  const s = size;
  switch (code) {
    case 'VCB':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#006B3F" />
          <path d="M20 9C15.5 9 11 13 11 18.5C11 24.5 16.5 29.2 20 31.5C23.5 29.2 29 24.5 29 18.5C29 13 24.5 9 20 9Z" fill="#7AC143" />
          <path d="M20 12.5C17 14 15.2 17 15.2 20.5C15.2 24 17.5 26.8 20 28.5C22.5 26.8 24.8 24 24.8 20.5C24.8 17 23 14 20 12.5Z" fill="#FFFFFF" />
        </svg>
      );
    case 'TCB':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#E31837" />
          <path d="M14 12L21 20L14 28L7 20L14 12Z" stroke="#FFFFFF" strokeWidth="2.8" />
          <path d="M26 12L33 20L26 28L19 20L26 12Z" stroke="#FFFFFF" strokeWidth="2.8" />
        </svg>
      );
    case 'MBBANK':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#141ED2" />
          <polygon points="20,8 22.8,15.8 31,15.8 24.4,20.5 26.9,28.5 20,23.7 13.1,28.5 15.6,20.5 9,15.8 17.2,15.8" fill="#EE0033" />
          <circle cx="20" cy="19.5" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'BIDV':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#006B68" />
          <circle cx="20" cy="13" r="3.4" fill="#F5B800" />
          <circle cx="26.5" cy="18" r="3.4" fill="#F5B800" />
          <circle cx="24" cy="25.8" r="3.4" fill="#F5B800" />
          <circle cx="16" cy="25.8" r="3.4" fill="#F5B800" />
          <circle cx="13.5" cy="18" r="3.4" fill="#F5B800" />
          <circle cx="20" cy="20" r="2.4" fill="#FFFFFF" />
        </svg>
      );
    case 'VIETINBANK':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#0055A5" />
          <path d="M10 20C10 14.5 14.5 10 20 10C25.5 10 30 14.5 30 20H10Z" fill="#E31837" />
          <path d="M10 20H30C30 25.5 25.5 30 20 30C14.5 30 10 25.5 10 20Z" fill="#00AEEF" />
          <rect x="16.5" y="16.5" width="7" height="7" rx="1" fill="#FFFFFF" />
        </svg>
      );
    case 'ACB':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#00529B" />
          <text x="20" y="24.5" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="900" fontFamily="system-ui, sans-serif">
            ACB
          </text>
          <path d="M10 29C15 26.5 25 26.5 30 29" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'VPBANK':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#008B45" />
          <path d="M20 9L25 18L20 23L15 18L20 9Z" fill="#FFFFFF" />
          <path d="M11 22L20 21L18 30L11 22Z" fill="#E31837" />
          <path d="M29 22L20 21L22 30L29 22Z" fill="#86EFAC" />
        </svg>
      );
    case 'TPBANK':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#662D91" />
          <polygon points="20,9 31,28 9,28" fill="none" stroke="#F7941D" strokeWidth="3.2" strokeLinejoin="round" />
          <polygon points="20,16 25.5,25.5 14.5,25.5" fill="#FFFFFF" />
        </svg>
      );
    case 'SACOMBANK':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#00509E" />
          <path d="M11 16C14 11 26 11 29 16" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" />
          <path d="M11 24C14 29 26 29 29 24" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          <text x="20" y="23" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="900" fontFamily="system-ui, sans-serif">
            STB
          </text>
        </svg>
      );
    case 'AGRIBANK':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#8E191C" />
          <rect x="9" y="9" width="22" height="22" rx="4" stroke="#E6B800" strokeWidth="2.4" />
          <path d="M14 26L20 13L26 26M16.5 22H23.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'VIB':
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#0066B3" />
          <circle cx="15" cy="16" r="4" fill="#F37021" />
          <circle cx="25" cy="16" r="4" fill="#38BDF8" />
          <circle cx="20" cy="25" r="4" fill="#FFFFFF" />
        </svg>
      );
    case 'NCB':
    default:
      return (
        <svg width={s} height={s} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0 rounded-lg">
          <rect width="40" height="40" rx="9" fill="#003B73" />
          <rect x="8" y="28" width="24" height="3.5" rx="1.75" fill="#D71920" />
          <text x="20" y="23" textAnchor="middle" fill="#FFFFFF" fontSize="12.5" fontWeight="900" fontFamily="system-ui, sans-serif">
            {code.slice(0, 3) || 'NH'}
          </text>
        </svg>
      );
  }
}
