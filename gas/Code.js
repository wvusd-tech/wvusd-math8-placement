/**
 * WVUSD 8th-to-High-School Math Placement Portal - Google Apps Script Backend
 *
 * Script Properties required:
 * - APP_SECRET_TOKEN: Shared secret token matching VITE_APP_SECRET_TOKEN
 * - GOOGLE_CLIENT_ID (optional): Google OAuth Client ID to strictly verify token `aud`
 */

const SPREADSHEET_ID = '1IlRtwFUj-zFj6n8Xkb2k6FsbHSSEUb5juG74s4QFau4';
const FORM_RESPONSES_SHEET_NAMES = ['Form Responses 1', 'Form Responses'];
const SITES_SHEET = 'Sites';

function getFormResponsesSheet_(ss) {
  for (let i = 0; i < FORM_RESPONSES_SHEET_NAMES.length; i++) {
    const s = ss.getSheetByName(FORM_RESPONSES_SHEET_NAMES[i]);
    if (s) return s;
  }
  return null;
}

// 0-based column indices for Form Responses
const COL = {
  TIMESTAMP: 0,           // A
  STUDENT_EMAIL: 1,       // B
  SITE: 2,                // C
  SCHOOL_YEAR: 3,         // D
  TEACHER_SP: 4,          // E (South Pointe)
  TEACHER_SUZANNE: 5,     // F (Suzanne)
  TEACHER_CHAPARRAL: 6,   // G (Chaparral)
  PERIOD: 7,              // H
  STUDENT_ID: 8,          // I
  RAW_SCORE: 9,           // J
  FIRST_NAME: 10,         // K
  LAST_NAME: 11,          // L
  BENCHMARK_PCT: 29,      // AD
  NEXT_YEAR_SCHOOL: 39,   // AN
  TEACHER_EMAIL: 40,      // AO (Teacher Email linked to student)
  CURRENT_GRADE: 41,      // AP (Current Grade entered by teacher)
  REC_PLACEMENT: 42,      // AQ (Matrix Recommendation)
  FINAL_PLACEMENT: 43,    // AR (Teacher Recommendation)
  TEACHER_COMMENTS: 44,   // AS (Teacher Comments)
  GLC_NOTES: 45           // AT (GLC Notes)
};

// 0-based column indices for Sites
const SITES_COL = {
  SITE: 0,          // A
  TEACHERS: 1,      // B
  TEACHER_EMAIL: 2, // C
  GLC: 3,           // D
  GLC_EMAIL: 4,     // E
  ADMIN: 5,         // F
  SUPER_ADMIN: 6    // G
};

/**
 * Handles GET requests (health check or authenticated data fetch).
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (!params.action) {
      return jsonResponse_({
        ok: true,
        service: 'wvusd-math8-placement',
        message: 'Endpoint active. POST with authentication tokens to access data.'
      });
    }
    return handleRequest_(params);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err.message || 'Internal server error',
      code: err.code || 500
    });
  }
}

/**
 * Handles POST requests (text/plain JSON body to avoid CORS preflight).
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw createError_('Missing request body.', 400);
    }
    let payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (_) {
      throw createError_('Invalid JSON request body.', 400);
    }
    return handleRequest_(payload);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err.message || 'Internal server error',
      code: err.code || 500
    });
  }
}

/**
 * Main authenticated router.
 */
function handleRequest_(payload) {
  const auth = authenticateRequest_(payload);
  const action = String(payload.action || 'getData');

  if (action === 'getData') {
    return jsonResponse_(getPlacementData_(auth));
  }
  if (action === 'saveTeacherUpdates') {
    return jsonResponse_(saveTeacherUpdates_(auth, payload.updates || []));
  }
  if (action === 'saveGlcNotes') {
    return jsonResponse_(saveGlcNotes_(auth, payload.updates || []));
  }

  throw createError_('Unknown action: ' + action, 400);
}

/**
 * Validates APP_SECRET_TOKEN, Google Sign-In ID token (@wvusd.org),
 * and resolves user role & permissions from the Sites tab.
 */
function authenticateRequest_(payload) {
  const props = PropertiesService.getScriptProperties();
  const expectedSecret = props.getProperty('APP_SECRET_TOKEN');
  if (!expectedSecret) {
    throw createError_('Server misconfiguration: APP_SECRET_TOKEN is not set in ScriptProperties.', 500);
  }

  const providedSecret = String((payload && payload.appSecretToken) || '');
  if (!providedSecret || providedSecret !== expectedSecret) {
    throw createError_('Unauthorized: Invalid or missing APP_SECRET_TOKEN.', 401);
  }

  const idToken = String((payload && payload.idToken) || '').trim();
  if (!idToken) {
    throw createError_('Unauthorized: Missing Google Sign-In ID token.', 401);
  }

  // Verify Google ID token via Google's tokeninfo endpoint
  const tokenResp = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true }
  );

  if (tokenResp.getResponseCode() !== 200) {
    throw createError_('Unauthorized: Invalid or expired Google Sign-In token.', 401);
  }

  const tokenInfo = JSON.parse(tokenResp.getContentText());
  const emailVerified = tokenInfo.email_verified === true || tokenInfo.email_verified === 'true';
  if (!emailVerified) {
    throw createError_('Unauthorized: Google account email is not verified.', 401);
  }

  const expectedClientId = props.getProperty('GOOGLE_CLIENT_ID');
  if (expectedClientId && tokenInfo.aud !== expectedClientId) {
    throw createError_('Unauthorized: Token audience mismatch.', 401);
  }

  const email = normalizeEmail_(tokenInfo.email);
  if (!email || !email.endsWith('@wvusd.org')) {
    throw createError_('Forbidden: Only @wvusd.org accounts are permitted.', 403);
  }
  if (tokenInfo.hd && String(tokenInfo.hd).toLowerCase() !== 'wvusd.org') {
    throw createError_('Forbidden: Hosted domain must be wvusd.org.', 403);
  }

  return resolveUserFromSites_(email, tokenInfo.name || email);
}

/**
 * Reads the Sites tab and determines the authenticated user's role (ADMIN, GLC, or TEACHER).
 */
function resolveUserFromSites_(email, displayName) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sitesSheet = ss.getSheetByName(SITES_SHEET);
  if (!sitesSheet) {
    throw createError_('Configuration error: Sites tab not found.', 500);
  }

  const rows = sitesSheet.getDataRange().getDisplayValues();
  if (rows.length < 2) {
    throw createError_('Configuration error: Sites tab is empty.', 500);
  }

  let isAdmin = false;
  let isSuperAdmin = false;
  const glcSites = [];
  const teacherMatches = [];
  const allTeachers = [];
  const allGlcSitesMap = {};

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const site = String(row[SITES_COL.SITE] || '').trim();
    const teacherName = String(row[SITES_COL.TEACHERS] || '').trim();
    const teacherEmailRaw = String(row[SITES_COL.TEACHER_EMAIL] || '').trim();
    const glcName = String(row[SITES_COL.GLC] || '').trim();
    const glcEmailRaw = String(row[SITES_COL.GLC_EMAIL] || '').trim();
    const adminRaw = String(row[SITES_COL.ADMIN] || '').trim();
    const superAdminRaw = String(row[SITES_COL.SUPER_ADMIN] || '').trim();

    if (site && teacherName) {
      allTeachers.push({
        site: site,
        teacherName: teacherName,
        teacherEmail: normalizeEmail_(teacherEmailRaw)
      });
    }

    if (site && (glcName || glcEmailRaw)) {
      allGlcSitesMap[site] = true;
    }

    if (emailMatchesCell_(email, superAdminRaw)) {
      isSuperAdmin = true;
    }

    if (emailMatchesCell_(email, adminRaw)) {
      isAdmin = true;
    }

    if (emailMatchesCell_(email, glcEmailRaw) && site) {
      if (glcSites.indexOf(site) === -1) {
        glcSites.push(site);
      }
    }

    if (emailMatchesCell_(email, teacherEmailRaw)) {
      teacherMatches.push({
        site: site,
        teacherName: teacherName,
        teacherEmail: normalizeEmail_(teacherEmailRaw)
      });
    }
  }

  if (isSuperAdmin || isAdmin) {
    return {
      email: email,
      displayName: displayName,
      role: 'ADMIN',
      isSuperAdmin: isSuperAdmin,
      glcSites: Object.keys(allGlcSitesMap),
      teacherMatches: teacherMatches,
      directory: {
        teachers: allTeachers,
        glcSites: Object.keys(allGlcSitesMap).sort()
      }
    };
  }

  if (glcSites.length > 0) {
    return {
      email: email,
      displayName: displayName,
      role: 'GLC',
      glcSites: glcSites,
      teacherMatches: [],
      directory: null
    };
  }

  if (teacherMatches.length > 0) {
    return {
      email: email,
      displayName: displayName,
      role: 'TEACHER',
      glcSites: [],
      teacherMatches: teacherMatches,
      directory: null
    };
  }

  throw createError_('Forbidden: Account ' + email + ' is not listed in the Sites tab.', 403);
}

/**
 * Fetches and server-side filters Form Responses rows for the authenticated user.
 */
function getPlacementData_(auth) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = getFormResponsesSheet_(ss);
  if (!sheet) {
    throw createError_('Configuration error: Form Responses tab not found.', 500);
  }

  const range = sheet.getDataRange();
  const values = range.getValues();
  const displayValues = range.getDisplayValues();

  const students = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const disp = displayValues[i];

    // Skip completely blank rows
    if (!disp[COL.STUDENT_ID] && !disp[COL.STUDENT_EMAIL] && !disp[COL.LAST_NAME]) {
      continue;
    }

    const record = buildStudentRecord_(row, disp, i + 1);

    // Server-side role filtering
    if (auth.role === 'TEACHER') {
      if (!isRowOwnedByTeacher_(record, auth.teacherMatches, auth.email)) {
        continue;
      }
    } else if (auth.role === 'GLC') {
      if (!isRowOwnedByGlc_(record, auth.glcSites)) {
        continue;
      }
    }

    students.push(record);
  }

  return {
    ok: true,
    user: {
      email: auth.email,
      displayName: auth.displayName,
      role: auth.role,
      glcSites: auth.glcSites,
      teacherMatches: auth.teacherMatches
    },
    directory: auth.directory,
    students: students
  };
}

/**
 * Batched save for Teacher edits (Current Math Grade, Recommended Placement,
 * Final Teacher Placement, Teacher Comments) using LockService.
 */
function saveTeacherUpdates_(auth, updates) {
  if (auth.role !== 'TEACHER' && auth.role !== 'ADMIN') {
    throw createError_('Forbidden: Only Teachers or Admins can save teacher placement updates.', 403);
  }
  if (!Array.isArray(updates) || updates.length === 0) {
    return { ok: true, updatedCount: 0, updatedRows: [] };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = getFormResponsesSheet_(ss);
    ensureOutputHeaders_(sheet);
    const range = sheet.getDataRange();
    const values = range.getValues();
    const displayValues = range.getDisplayValues();

    const updatedRows = [];

    for (let k = 0; k < updates.length; k++) {
      const upd = updates[k];
      const rowNum = Number(upd.rowNumber);
      if (!rowNum || rowNum < 2 || rowNum > values.length) {
        throw createError_('Invalid rowNumber: ' + upd.rowNumber, 400);
      }

      const rowIdx = rowNum - 1;
      const row = values[rowIdx];
      const disp = displayValues[rowIdx];
      const record = buildStudentRecord_(row, disp, rowNum);

      // Verify studentId matches to prevent stale-row overwrites
      if (upd.studentId && String(upd.studentId).trim() !== record.studentId) {
        throw createError_('Row mismatch for Student ID ' + upd.studentId + '. Please refresh and try again.', 409);
      }

      // Server-side authorization check for TEACHER role
      if (auth.role === 'TEACHER' && !isRowOwnedByTeacher_(record, auth.teacherMatches, auth.email)) {
        throw createError_('Forbidden: You are not authorized to edit student ' + record.studentId + '.', 403);
      }

      const grade = normalizeGrade_(upd.currentMathGrade);
      const recPlacement = calculateRecommendedPlacement_(record.benchmarkScore, grade);
      const finalPlacement = String(upd.finalPlacement || recPlacement || '').trim();
      const teacherComments = String(upd.teacherComments || '');

      sheet.getRange(rowNum, COL.CURRENT_GRADE + 1).setValue(grade);
      sheet.getRange(rowNum, COL.REC_PLACEMENT + 1).setValue(recPlacement);
      sheet.getRange(rowNum, COL.FINAL_PLACEMENT + 1).setValue(finalPlacement);
      sheet.getRange(rowNum, COL.TEACHER_COMMENTS + 1).setValue(teacherComments);

      updatedRows.push({
        rowNumber: rowNum,
        studentId: record.studentId,
        currentMathGrade: grade,
        recommendedPlacement: recPlacement,
        finalPlacement: finalPlacement,
        teacherComments: teacherComments
      });
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      updatedCount: updatedRows.length,
      updatedRows: updatedRows
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Batched save for GLC Notes (Col AR) using LockService.
 */
function saveGlcNotes_(auth, updates) {
  if (auth.role !== 'GLC' && auth.role !== 'ADMIN') {
    throw createError_('Forbidden: Only GLCs or Admins can save GLC notes.', 403);
  }
  if (!Array.isArray(updates) || updates.length === 0) {
    return { ok: true, updatedCount: 0, updatedRows: [] };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = getFormResponsesSheet_(ss);
    ensureOutputHeaders_(sheet);
    const range = sheet.getDataRange();
    const values = range.getValues();
    const displayValues = range.getDisplayValues();

    const updatedRows = [];

    for (let k = 0; k < updates.length; k++) {
      const upd = updates[k];
      const rowNum = Number(upd.rowNumber);
      if (!rowNum || rowNum < 2 || rowNum > values.length) {
        throw createError_('Invalid rowNumber: ' + upd.rowNumber, 400);
      }

      const rowIdx = rowNum - 1;
      const record = buildStudentRecord_(values[rowIdx], displayValues[rowIdx], rowNum);

      if (upd.studentId && String(upd.studentId).trim() !== record.studentId) {
        throw createError_('Row mismatch for Student ID ' + upd.studentId + '. Please refresh and try again.', 409);
      }

      if (auth.role === 'GLC' && !isRowOwnedByGlc_(record, auth.glcSites)) {
        throw createError_('Forbidden: You are not authorized to edit GLC notes for student ' + record.studentId + '.', 403);
      }

      const glcNotes = String(upd.glcNotes || '');
      sheet.getRange(rowNum, COL.GLC_NOTES + 1).setValue(glcNotes);

      updatedRows.push({
        rowNumber: rowNum,
        studentId: record.studentId,
        glcNotes: glcNotes
      });
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      updatedCount: updatedRows.length,
      updatedRows: updatedRows
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Ensures output headers exist in AP1:AT1 without overwriting existing headers.
 */
function ensureOutputHeaders_(sheet) {
  const headers = [
    { col: COL.CURRENT_GRADE + 1, label: 'Current Grade' },
    { col: COL.REC_PLACEMENT + 1, label: 'Matrix Recommendation' },
    { col: COL.FINAL_PLACEMENT + 1, label: 'Teacher Recommendation' },
    { col: COL.TEACHER_COMMENTS + 1, label: 'Teacher Comments' },
    { col: COL.GLC_NOTES + 1, label: 'GLC Notes' }
  ];
  for (let i = 0; i < headers.length; i++) {
    const cell = sheet.getRange(1, headers[i].col);
    if (!String(cell.getValue() || '').trim()) {
      cell.setValue(headers[i].label);
    }
  }
}

/**
 * Builds a normalized student record from a Form Responses row.
 */
function buildStudentRecord_(row, disp, rowNumber) {
  const site = String(disp[COL.SITE] || '').trim();
  const currentTeacher = coalesceCurrentTeacher_(site, disp);
  const benchmarkScore = resolveBenchmarkScore_(
    row[COL.BENCHMARK_PCT],
    disp[COL.BENCHMARK_PCT],
    row[COL.RAW_SCORE],
    disp[COL.RAW_SCORE]
  );
  const currentMathGrade = normalizeGrade_(disp[COL.CURRENT_GRADE]);
  const storedRec = String(disp[COL.REC_PLACEMENT] || '').trim();
  const calculatedRec = calculateRecommendedPlacement_(benchmarkScore, currentMathGrade);

  return {
    rowNumber: rowNumber,
    timestamp: String(disp[COL.TIMESTAMP] || '').trim(),
    studentEmail: String(disp[COL.STUDENT_EMAIL] || '').trim(),
    site: site,
    schoolYear: String(disp[COL.SCHOOL_YEAR] || '').trim(),
    currentTeacher: currentTeacher,
    teacherEmail: normalizeEmail_(disp[COL.TEACHER_EMAIL]),
    period: String(disp[COL.PERIOD] || '').trim(),
    studentId: String(disp[COL.STUDENT_ID] || '').trim(),
    rawScore: String(disp[COL.RAW_SCORE] || '').trim(),
    firstName: String(disp[COL.FIRST_NAME] || '').trim(),
    lastName: String(disp[COL.LAST_NAME] || '').trim(),
    benchmarkScore: benchmarkScore,
    currentMathGrade: currentMathGrade,
    nextYearSchool: String(disp[COL.NEXT_YEAR_SCHOOL] || '').trim(),
    recommendedPlacement: calculatedRec || storedRec,
    finalPlacement: String(disp[COL.FINAL_PLACEMENT] || '').trim(),
    teacherComments: String(disp[COL.TEACHER_COMMENTS] || ''),
    glcNotes: String(disp[COL.GLC_NOTES] || '')
  };
}

/**
 * Coalesces Col E (South Pointe), Col F (Suzanne), Col G (Chaparral) based on Col C (Site).
 */
function coalesceCurrentTeacher_(site, disp) {
  const s = site.toLowerCase();
  if (s.indexOf('south pointe') !== -1) {
    return String(disp[COL.TEACHER_SP] || '').trim();
  }
  if (s.indexOf('suzanne') !== -1) {
    return String(disp[COL.TEACHER_SUZANNE] || '').trim();
  }
  if (s.indexOf('chaparral') !== -1) {
    return String(disp[COL.TEACHER_CHAPARRAL] || '').trim();
  }
  return String(disp[COL.TEACHER_SP] || disp[COL.TEACHER_SUZANNE] || disp[COL.TEACHER_CHAPARRAL] || '').trim();
}

/**
 * Checks if a student row belongs to the teacher via Col AO (teacherEmail)
 * or via Sites teacher name/email match.
 */
function isRowOwnedByTeacher_(record, teacherMatches, authEmail) {
  if (record.teacherEmail) {
    if (authEmail && record.teacherEmail === normalizeEmail_(authEmail)) {
      return true;
    }
    for (let i = 0; i < teacherMatches.length; i++) {
      if (teacherMatches[i].teacherEmail && record.teacherEmail === normalizeEmail_(teacherMatches[i].teacherEmail)) {
        return true;
      }
    }
  }

  const rowSite = normalizeText_(record.site);
  const rowTeacher = normalizeText_(record.currentTeacher);
  if (!rowTeacher) return false;

  for (let i = 0; i < teacherMatches.length; i++) {
    const match = teacherMatches[i];
    const matchSite = normalizeText_(match.site);
    const matchName = normalizeText_(match.teacherName);
    const matchEmail = normalizeText_(match.teacherEmail);

    const siteOk = !matchSite || rowSite === matchSite || rowSite.indexOf(matchSite) !== -1 || matchSite.indexOf(rowSite) !== -1;
    const teacherOk = rowTeacher === matchName || (matchEmail && rowTeacher === matchEmail);

    if (siteOk && teacherOk) {
      return true;
    }
  }
  return false;
}

/**
 * Checks if a student row's Next Year School (Col AN) matches the GLC's Site (Col A in Sites).
 */
function isRowOwnedByGlc_(record, glcSites) {
  const dest = normalizeText_(record.nextYearSchool);
  if (!dest) return false;

  for (let i = 0; i < glcSites.length; i++) {
    const site = normalizeText_(glcSites[i]);
    if (dest === site || dest.indexOf(site) !== -1 || site.indexOf(dest) !== -1) {
      return true;
    }
  }
  return false;
}

/**
 * Placement calculation logic:
 * - Score % >= 55: Grade A/B/C -> "Algebra 1", else -> "Double Period Algebra 1"
 * - Score % >= 40: Grade A/B -> "Algebra 1", Grade C -> "Double Period Algebra 1", else -> "Intro to Algebra"
 * - Score % >= 0:  Grade A/B/C -> "Double Period Algebra 1", Grade D/F -> "Intro to Algebra"
 */
function calculateRecommendedPlacement_(scorePercent, grade) {
  if (scorePercent === null || scorePercent === undefined || isNaN(scorePercent)) {
    return '';
  }
  const g = normalizeGrade_(grade);
  if (!g) {
    return '';
  }

  if (scorePercent >= 55) {
    return (g === 'A' || g === 'B' || g === 'C') ? 'Algebra 1' : 'Double Period Algebra 1';
  }
  if (scorePercent >= 40) {
    if (g === 'A' || g === 'B') return 'Algebra 1';
    if (g === 'C') return 'Double Period Algebra 1';
    return 'Intro to Algebra';
  }
  if (scorePercent >= 0) {
    if (g === 'A' || g === 'B' || g === 'C') return 'Double Period Algebra 1';
    return 'Intro to Algebra';
  }
  return '';
}

function resolveBenchmarkScore_(pctRaw, pctDisp, scoreRaw, scoreDisp) {
  const fromPct = parseScorePercent_(pctRaw, pctDisp);
  if (fromPct !== null) {
    return fromPct;
  }

  // Fallback: compute percentage from Col J (Raw Score, e.g., "15 / 25" or "24/25" or 15)
  const rawStr = String(scoreDisp || scoreRaw || '').trim();
  if (!rawStr) return null;

  const fracMatch = rawStr.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fracMatch) {
    const num = parseFloat(fracMatch[1]);
    const den = parseFloat(fracMatch[2]);
    if (!isNaN(num) && !isNaN(den) && den > 0) {
      return Math.round((num / den) * 1000) / 10;
    }
  }

  const numOnly = parseFloat(rawStr);
  if (!isNaN(numOnly) && numOnly >= 0 && numOnly <= 25) {
    return Math.round((numOnly / 25) * 1000) / 10;
  }

  return null;
}

function parseScorePercent_(rawValue, displayValue) {
  const dispStr = String(displayValue || '').trim();
  if (dispStr.indexOf('%') !== -1) {
    const parsed = parseFloat(dispStr.replace('%', '').trim());
    return isNaN(parsed) ? null : parsed;
  }
  if (typeof rawValue === 'number' && !isNaN(rawValue)) {
    return rawValue;
  }
  const str = String(rawValue || '').trim();
  if (!str) return null;
  const parsed = parseFloat(str.replace('%', '').trim());
  return isNaN(parsed) ? null : parsed;
}

function normalizeGrade_(grade) {
  const g = String(grade || '').trim().toUpperCase();
  if (!g) return '';
  const letter = g.charAt(0);
  if (['A', 'B', 'C', 'D', 'F'].indexOf(letter) !== -1) {
    return letter;
  }
  return '';
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizeText_(val) {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function emailMatchesCell_(email, cellText) {
  if (!cellText) return false;
  const parts = String(cellText).split(/[,;\s]+/);
  for (let i = 0; i < parts.length; i++) {
    if (normalizeEmail_(parts[i]) === email) {
      return true;
    }
  }
  return false;
}

function createError_(message, code) {
  const err = new Error(message);
  err.code = code || 500;
  return err;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
