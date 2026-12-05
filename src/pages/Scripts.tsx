import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Apple, ArrowUpRight, Check, Copy, Monitor, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import Brand from '../components/Brand';
import { usePageTitle } from '../hooks/usePageTitle';
import { DEVICE_ADMIN } from '../shared/deviceAccount';
import { macSetupCommand, windowsSetupCommand } from '../shared/setupCommands';
import { setupDownloadUrls } from '../shared/setupScripts';

function ScriptSection({ id, platform, icon, command, scriptUrl, children }: {
  id: string;
  platform: string;
  icon: ReactNode;
  command: string;
  scriptUrl: string;
  children: ReactNode;
}) {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'selected'>('idle');

  async function copyCommand(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(command);
        setCopyStatus('copied');
        return;
      } catch {
        // Try copying the selected text when the Clipboard API is denied.
      }
    }

    // Plain HTTP LAN addresses may lack the Clipboard API.
    const field = fieldRef.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.select();
    try {
      if (document.execCommand('copy')) {
        button.focus({ preventScroll: true });
        setCopyStatus('copied');
        return;
      }
    } catch {
      // Keep the command selected for manual copying.
    }
    setCopyStatus('selected');
  }

  return (
    <section className="grid min-w-0 gap-5 p-5 sm:p-7 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-8" aria-labelledby={`${id}-title`}>
      <div className="min-w-0">
        <h2 id={`${id}-title`} className="flex items-center gap-2.5 font-display text-xl font-semibold text-slate-900">
          {icon}
          {platform}
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700">{children}</ol>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`${id}-command`} className="text-sm font-semibold text-slate-900">Setup command</label>
          <button
            type="button"
            aria-label={`Copy ${platform} setup command`}
            onClick={copyCommand}
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {copyStatus === 'copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copyStatus === 'copied' ? 'Copied' : 'Copy command'}
          </button>
        </div>
        <textarea
          ref={fieldRef}
          id={`${id}-command`}
          value={command}
          rows={6}
          readOnly
          spellCheck={false}
          className="mt-2 block w-full resize-y rounded-lg border border-slate-700 bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:h-28"
        />
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-xs">
          <a href={scriptUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-blue-700 underline underline-offset-2 hover:no-underline">
            View {platform} script <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <span role="status" className="text-slate-700">
            {copyStatus === 'copied' && 'Command copied to clipboard.'}
            {copyStatus === 'selected' && 'Command selected. Copy it with Ctrl+C or Command+C.'}
          </span>
        </div>
      </div>
    </section>
  );
}

export default function Scripts() {
  usePageTitle('Scripts');
  const { origin, hostname } = window.location;
  const urls = setupDownloadUrls(origin);

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-sans text-slate-900">
      <header className="ww-sidebar">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Brand />
          <Link to="/login" className="inline-flex items-center gap-1.5 rounded-md px-1 py-2 text-sm font-medium text-white underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            Admin sign in <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-8 sm:pt-12">
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Scripts</h1>
        <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-slate-700 sm:text-base">
          Open this page on the Windows PC or MacBook you want to set up. Copy the matching command and run it in that device’s terminal.
        </p>
        <p className="mt-2 text-sm text-slate-700">You’ll need the local <code>{DEVICE_ADMIN}</code> administrator account set up by your IT team.</p>

        <div className="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          <ScriptSection
            id="windows"
            platform="Windows"
            icon={<Monitor className="h-5 w-5 text-blue-700" aria-hidden="true" />}
            command={windowsSetupCommand(urls.windows, hostname)}
            scriptUrl={urls.windows}
          >
            <li>Open <strong>Windows PowerShell</strong> with <strong>Run as administrator</strong>.</li>
            <li>Paste the command and press Enter. If prompted, enter the WallpaperWizard server’s LAN IPv4 address.</li>
          </ScriptSection>
          <ScriptSection
            id="macos"
            platform="MacBook"
            icon={<Apple className="h-5 w-5 text-blue-700" aria-hidden="true" />}
            command={macSetupCommand(urls.macos, urls.macosProfile)}
            scriptUrl={urls.macos}
          >
            <li>Open <strong>Terminal</strong> on the MacBook.</li>
            <li>Paste the command and press Return. Enter your local administrator password when <code>sudo</code> prompts.</li>
            <li>Review and install the wallpaper profile in <strong>Device Management</strong> when setup opens it.</li>
          </ScriptSection>
        </div>

        <section className="mt-6 flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm" aria-labelledby="scripts-next">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          <div>
            <h2 id="scripts-next" className="font-semibold text-slate-900">After setup</h2>
            <p className="mt-1 text-blue-900">Ask your WallpaperWizard administrator to scan for and approve this device in the dashboard.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
