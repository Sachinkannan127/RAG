import React, { useEffect } from 'react';
import {
  Show,
  SignInButton,
  UserButton,
  useAuth,
  useClerk,
  useUser,
} from '@clerk/react';
import { LogIn } from 'lucide-react';
import {
  exchangeClerkToken,
  getOrCreateGuestUserId,
  revokeAuthSession,
  setActiveUserId,
} from '../services/ragApi';

export const CLERK_PUBLISHABLE_KEY = (
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || ''
).trim();

/**
 * Top-bar Clerk Sign-In button & UserButton avatar (Clerk Core 3 @clerk/react).
 */
export function ClerkAuthControls() {
  if (!CLERK_PUBLISHABLE_KEY) return null;

  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stroke-light dark:border-stroke-dark bg-surface-light/85 dark:bg-surface-dark/85 px-3 py-1.5 text-xs font-medium text-ink-light dark:text-ink-dark backdrop-blur-md transition-colors hover:border-accent-indigo/60 hover:text-accent-indigo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
          >
            <LogIn className="h-3.5 w-3.5 text-accent-indigo" />
            <span>Sign in</span>
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <div className="flex items-center">
          <UserButton
            afterSignOutUrl="/"
            appearance={{
              elements: {
                avatarBox: 'h-8 w-8 ring-1 ring-accent-indigo/40',
              },
            }}
          />
        </div>
      </Show>
    </>
  );
}

/**
 * Headless bridge inside ClerkProvider exchanging Clerk session JWTs for backend
 * access/refresh tokens and enforcing dynamic per-user isolation.
 */
export function ClerkSessionBridge({ onAuthChange }) {
  const { user, isLoaded } = useUser();
  const { getToken } = useAuth();
  const { openSignIn } = useClerk();

  useEffect(() => {
    if (!isLoaded) return undefined;
    let cancelled = false;

    const syncSession = async () => {
      if (!user) {
        const guestId = getOrCreateGuestUserId();
        setActiveUserId(guestId);
        if (!cancelled) {
          onAuthChange?.({
            userId: guestId,
            isSignedIn: false,
            isAuthLoaded: true,
            email: null,
            name: null,
            getToken,
            openSignIn,
          });
        }
        await revokeAuthSession();
        return;
      }

      setActiveUserId(user.id);
      const email = user.primaryEmailAddress?.emailAddress || null;
      const displayName =
        user.firstName ||
        user.fullName ||
        user.username ||
        (email ? email.split('@')[0] : null);
      if (!cancelled) {
        onAuthChange?.({
          userId: user.id,
          isSignedIn: true,
          isAuthLoaded: true,
          email,
          name: displayName,
          getToken,
          openSignIn,
        });
      }

      try {
        const clerkJwt = await getToken();
        if (clerkJwt && !cancelled) {
          await exchangeClerkToken(clerkJwt);
        }
      } catch {
        // silent sync fallback
      }
    };

    syncSession();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, user, getToken, openSignIn, onAuthChange]);

  return null;
}
