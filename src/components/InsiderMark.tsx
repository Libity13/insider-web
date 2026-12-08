// สัญลักษณ์ Insider: สายลับหมวกปีก แว่นดำ ปกเสื้อโค้ทตั้ง — วาดขึ้นใหม่ (ไม่ใช้ไอคอนจากคลังที่ติดลิขสิทธิ์)
// ใช้ currentColor → สีตาม text-* ของที่วาง (ปกติ text-destructive = ember)

interface Props {
  className?: string;
  /** ใส่เมื่อไอคอนสื่อความหมายเอง (ไม่มีข้อความกำกับข้าง ๆ) */
  title?: string;
}

export function InsiderMark({ className = 'size-6', title }: Props) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="currentColor"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {/* ทรงหมวก มีรอยบุ๋มกลาง */}
      <path d="M19 23c0-9 3.2-15 7.6-15 2.1 0 3.4 1.6 5.4 1.6S35.3 8 37.4 8C41.8 8 45 14 45 23c-4 1.3-8.4 1.9-13 1.9S23 24.3 19 23Z" />
      {/* ปีกหมวก */}
      <ellipse cx="32" cy="28.2" rx="23" ry="5.2" />
      {/* แว่นดำสองข้าง */}
      <path d="M20.5 34.6h10.2c0 3.6-2.2 5.6-5.1 5.6s-5.1-2-5.1-5.6Z" />
      <path d="M33.3 34.6h10.2c0 3.6-2.2 5.6-5.1 5.6s-5.1-2-5.1-5.6Z" />
      {/* ปกเสื้อโค้ทซ้าย-ขวา ตั้งขึ้นปิดหน้า */}
      <path d="M17.6 35.5 7 46.8l9.4 3.4-6.6 4.6L27.5 62l-2.7-9.1 5.2-1.6c-6.4-3.3-10.6-8.7-12.4-15.8Z" />
      <path d="M46.4 35.5 57 46.8l-9.4 3.4 6.6 4.6L35.4 62c3.7-6.6 9.5-13.7 11-26.5Z" />
    </svg>
  );
}
