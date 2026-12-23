import Link from 'next/link';
import Image from 'next/image';

export function SiteFooter() {
  return <footer data-public-footer className="border-t border-[#476258] bg-[#092e28] px-[6%] py-10 text-[#edf4ed]">
    <div className="mx-auto flex max-w-[1200px] flex-col gap-8 md:flex-row md:items-start md:justify-between">
      <div><Link href="/" className="inline-flex items-center gap-2 text-xl font-bold" aria-label="DuQana home"><Image src="/icons/logo-mark-v2.png" alt="" width={30} height={30} /><span data-duqana-wordmark>DuQana</span></Link><p className="mt-2 text-sm text-[#bdcec2]">Sales, stock and receipts for your shop.</p></div>
      <nav aria-label="Footer" className="flex max-w-xl flex-wrap gap-x-6 gap-y-1 text-sm [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center [&>a]:underline-offset-4 [&>a:hover]:underline">
        <Link href="/features">Features</Link><Link href="/#pricing">Pricing</Link><Link href="/about">About</Link><Link href="/help">Help centre</Link><Link href="/contact">Contact</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/delete-account">Delete account</Link>
      </nav>
    </div>
    <p className="mx-auto mt-8 max-w-[1200px] text-xs text-[#bdcec2]">© {new Date().getFullYear()} DuQana</p>
  </footer>;
}
