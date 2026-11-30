import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { getConfigIssues } from '../utils/api';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            hd?: string;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              width?: number;
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
            }
          ) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

interface GoogleSignInGateProps {
  onCredential: (idToken: string) => void;
  authError: string | null;
}

export function GoogleSignInGate({
  onCredential,
  authError,
}: GoogleSignInGateProps) {
  const buttonRef = useRef<HTMLDivElement | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const configIssues = getConfigIssues();
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  useEffect(() => {
    if (!clientId || configIssues.length > 0) return;

    let attempts = 0;
    const maxAttempts = 30;

    const tryInit = () => {
      if (window.google?.accounts?.id && buttonRef.current) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          hd: 'wvusd.org',
          callback: (resp) => {
            if (!resp.credential) {
              setLocalError('Google Sign-In did not return a credential.');
              return;
            }
            setLocalError(null);
            onCredential(resp.credential);
          },
        });
        buttonRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(buttonRef.current, {
          theme: 'filled_blue',
          size: 'large',
          width: 280,
          text: 'signin_with',
        });
        return true;
      }
      return false;
    };

    if (tryInit()) return;

    const timer = window.setInterval(() => {
      attempts += 1;
      if (tryInit() || attempts >= maxAttempts) {
        window.clearInterval(timer);
        if (attempts >= maxAttempts && !window.google?.accounts?.id) {
          setLocalError(
            'Unable to load Google Sign-In script. Please check your network or ad blocker.'
          );
        }
      }
    }, 200);

    return () => window.clearInterval(timer);
  }, [clientId, configIssues.length, onCredential]);

  const errorMessage = authError || localError;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-slate-100 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center mb-4 shadow-sm">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            WVUSD Math 8 Placement Portal
          </h1>
          <p className="text-sm text-slate-600 mt-1.5">
            8th-to-High-School Math Course Placement
          </p>
          <p className="text-xs text-slate-500 mt-4 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            Sign in with your <span className="font-semibold">@wvusd.org</span>{' '}
            Google account. Access is restricted to authorized Teachers, GLCs,
            and Administrators.
          </p>
        </div>

        {configIssues.length > 0 ? (
          <div className="mt-6 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              Environment Configuration Required
            </div>
            <ul className="list-disc list-inside pl-1 space-y-0.5">
              {configIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-center">
            <div ref={buttonRef} className="min-h-[44px]" />
          </div>
        )}

        {errorMessage && (
          <div className="mt-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
