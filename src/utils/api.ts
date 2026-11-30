import {
  GlcNoteUpdatePayload,
  PortalDataResponse,
  SaveResponse,
  TeacherUpdatePayload,
} from '../types';

const GAS_WEBAPP_URL = import.meta.env.VITE_GAS_WEBAPP_URL as string | undefined;
const APP_SECRET_TOKEN = import.meta.env.VITE_APP_SECRET_TOKEN as
  | string
  | undefined;

export function getConfigIssues(): string[] {
  const issues: string[] = [];
  if (!GAS_WEBAPP_URL) issues.push('VITE_GAS_WEBAPP_URL is not configured.');
  if (!APP_SECRET_TOKEN)
    issues.push('VITE_APP_SECRET_TOKEN is not configured.');
  if (!import.meta.env.VITE_GOOGLE_CLIENT_ID)
    issues.push('VITE_GOOGLE_CLIENT_ID is not configured.');
  return issues;
}

async function postToGas<T>(
  action: string,
  idToken: string,
  extraPayload: Record<string, unknown> = {}
): Promise<T> {
  if (!GAS_WEBAPP_URL || !APP_SECRET_TOKEN) {
    throw new Error(
      'Missing environment configuration (VITE_GAS_WEBAPP_URL or VITE_APP_SECRET_TOKEN).'
    );
  }
  if (!idToken) {
    throw new Error('Missing Google Sign-In ID token.');
  }

  const response = await fetch(GAS_WEBAPP_URL, {
    method: 'POST',
    // text/plain avoids CORS preflight OPTIONS requests on Google Apps Script
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action,
      appSecretToken: APP_SECRET_TOKEN,
      idToken,
      ...extraPayload,
    }),
  });

  if (!response.ok) {
    throw new Error(`Server responded with HTTP ${response.status}`);
  }

  const data = await response.json();
  if (!data || !data.ok) {
    throw new Error(data?.error || 'Request failed on server.');
  }

  return data as T;
}

export function fetchPortalData(idToken: string): Promise<PortalDataResponse> {
  return postToGas<PortalDataResponse>('getData', idToken);
}

export function saveTeacherUpdates(
  idToken: string,
  updates: TeacherUpdatePayload[]
): Promise<SaveResponse<TeacherUpdatePayload & { recommendedPlacement: string }>> {
  return postToGas('saveTeacherUpdates', idToken, { updates });
}

export function saveGlcNotes(
  idToken: string,
  updates: GlcNoteUpdatePayload[]
): Promise<SaveResponse<GlcNoteUpdatePayload>> {
  return postToGas('saveGlcNotes', idToken, { updates });
}
