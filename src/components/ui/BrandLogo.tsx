import Image from 'next/image';

interface BrandLogoProps {
  /** Logo icon size in px (width & height). Default 28. */
  logoSize?: number;
  /** Whether to render the "Training Day" text. Default true. */
  showText?: boolean;
  /** Show the brand text on mobile too (default it's hidden below sm). */
  showTextOnMobile?: boolean;
  /** Tailwind class string for the text element. */
  textClass?: string;
  /** Image source path. Default '/logobg.png' (icon only). */
  src?: string;
}

export default function BrandLogo({
  logoSize = 28,
  showText = true,
  showTextOnMobile = false,
  textClass = 'font-bold tracking-wide text-xl text-white',
  src = '/logobg.png',
}: BrandLogoProps) {
  return (
    <div className="flex items-center gap-2.5">
      <Image
        src={src}
        alt="Training Day"
        width={logoSize}
        height={logoSize}
        className="shrink-0"
        priority
      />
      {showText && (
        <span className={`${textClass} ${showTextOnMobile ? '' : 'hidden sm:inline'}`}>
          Training Day
        </span>
      )}
    </div>
  );
}
