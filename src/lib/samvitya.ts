import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { SamvityaPassHolder, GeneratedGtaTicket } from '@/types/samvitya';

export const SAMVITYA_BUYERS_COLLECTION = 'samvitya_passholders';
export const GTA6_TICKETS_COLLECTION = 'gta6_event_tickets';

// ── Passholders / VTOP Whitelist ─────────────────────────────────────────────

export function subscribeToPassholders(
  onUpdate: (passholders: SamvityaPassHolder[]) => void,
  onError?: (error: Error) => void
): () => void {
  try {
    const q = query(collection(db, SAMVITYA_BUYERS_COLLECTION));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: SamvityaPassHolder[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<SamvityaPassHolder, 'id'>),
        }));
        onUpdate(list);
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  } catch (err: any) {
    if (onError) onError(err);
    return () => {};
  }
}

export async function addPassholder(
  passholder: Omit<SamvityaPassHolder, 'id'>,
  adminEmail: string
): Promise<boolean> {
  try {
    const cleanEmail = passholder.email.trim().toLowerCase();
    const docId = cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_');
    const docRef = doc(db, SAMVITYA_BUYERS_COLLECTION, docId);

    await setDoc(docRef, {
      ...passholder,
      email: cleanEmail,
      regNumber: (passholder.regNumber || '').trim().toUpperCase(),
      name: passholder.name.trim(),
      vtopTransactionId: (passholder.vtopTransactionId || 'VTOP-MANUAL').trim(),
      importedAt: new Date().toISOString(),
      importedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.error('Failed to add passholder:', err);
    return false;
  }
}

export async function deletePassholder(id: string): Promise<boolean> {
  try {
    await deleteDoc(doc(db, SAMVITYA_BUYERS_COLLECTION, id));
    return true;
  } catch (err) {
    console.error('Failed to delete passholder:', err);
    return false;
  }
}

export async function bulkImportPassholders(
  passholders: Array<Omit<SamvityaPassHolder, 'id'>>,
  adminEmail: string
): Promise<{ added: number; failed: number }> {
  let added = 0;
  let failed = 0;

  // Process in chunks of 450 (Firestore batch limit is 500)
  const chunkSize = 400;
  for (let i = 0; i < passholders.length; i += chunkSize) {
    const chunk = passholders.slice(i, i + chunkSize);
    const batch = writeBatch(db);

    chunk.forEach((p) => {
      const cleanEmail = (p.email || '').trim().toLowerCase();
      if (!cleanEmail) {
        failed++;
        return;
      }
      const docId = cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_');
      const docRef = doc(db, SAMVITYA_BUYERS_COLLECTION, docId);
      batch.set(docRef, {
        email: cleanEmail,
        name: (p.name || 'Participant').trim(),
        regNumber: (p.regNumber || '').trim().toUpperCase(),
        vtopTransactionId: (p.vtopTransactionId || 'VTOP-BULK').trim(),
        passType: p.passType || 'SAMVITYA_FEST_PASS',
        importedAt: new Date().toISOString(),
        importedBy: adminEmail,
        updatedAt: serverTimestamp(),
      });
      added++;
    });

    try {
      await batch.commit();
    } catch (err) {
      console.error('Batch commit failed:', err);
      failed += chunk.length;
      added -= chunk.length;
    }
  }

  return { added, failed };
}

// ── GTA 6 Issued Tickets & Venue Check-In ────────────────────────────────────

export function subscribeToGtaTickets(
  onUpdate: (tickets: GeneratedGtaTicket[]) => void,
  onError?: (error: Error) => void
): () => void {
  try {
    const q = query(collection(db, GTA6_TICKETS_COLLECTION));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: GeneratedGtaTicket[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as GeneratedGtaTicket),
          ticketId: docSnap.id,
        }));
        onUpdate(list);
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  } catch (err: any) {
    if (onError) onError(err);
    return () => {};
  }
}

export async function verifyAndAdmitTicket(
  ticketQueryStr: string,
  crewEmail: string
): Promise<{
  success: boolean;
  ticket?: GeneratedGtaTicket;
  alreadyAdmitted?: boolean;
  message: string;
}> {
  let cleanQuery = ticketQueryStr.trim();
  if (!cleanQuery) {
    return { success: false, message: 'Please enter or scan a valid Ticket ID, Reg No, or QR Code.' };
  }

  // Extract best identifier if raw QR JSON payload was passed directly
  const extraSearchKeys: string[] = [];
  try {
    if (cleanQuery.startsWith('{') && cleanQuery.endsWith('}')) {
      const parsed = JSON.parse(cleanQuery) as Record<string, unknown>;
      const candidates = [
        parsed.reg,
        parsed.regNumber,
        parsed.email,
        parsed.usr,
        parsed.code,
        parsed.ticketId,
        parsed.tId,
        parsed.id,
        parsed.auth,
      ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim())
        .filter((v) => v !== '.' && v.toUpperCase() !== 'VERIFIED' && v.toUpperCase() !== 'SAMVITYA-VERIFIED');

      if (candidates.length > 0) {
        cleanQuery = candidates[0];
        extraSearchKeys.push(...candidates.slice(1));
      }
    }
  } catch {}

  const cleanUpper = cleanQuery.toUpperCase();
  const cleanLower = cleanQuery.toLowerCase();
  const allQueryKeys = [cleanQuery, ...extraSearchKeys];
  const allUpperKeys = new Set(allQueryKeys.map((k) => k.toUpperCase()));
  const allLowerKeys = new Set(allQueryKeys.map((k) => k.toLowerCase()));

  try {
    const ticketsCol = collection(db, GTA6_TICKETS_COLLECTION);

    // 1. Check gta6_event_tickets by direct doc ID, ticketId, verificationCode, regNumber, partnerRegNumber, or vtopTransactionId
    let foundDoc: { id: string; data: () => Record<string, unknown> } | null = null;
    const directSnap = await getDoc(doc(db, GTA6_TICKETS_COLLECTION, cleanQuery));
    if (directSnap.exists()) {
      foundDoc = directSnap;
    }

    if (!foundDoc) {
      const queries = [
        query(ticketsCol, where('ticketId', '==', cleanQuery)),
        query(ticketsCol, where('verificationCode', '==', cleanUpper)),
        query(ticketsCol, where('regNumber', '==', cleanUpper)),
        query(ticketsCol, where('partnerRegNumber', '==', cleanUpper)),
        query(ticketsCol, where('vtopTransactionId', '==', cleanQuery)),
      ];
      for (const q of queries) {
        const snap = await getDocs(q);
        if (!snap.empty) {
          foundDoc = snap.docs[0];
          break;
        }
      }
    }

    if (foundDoc) {
      const ticketData = foundDoc.data() as unknown as GeneratedGtaTicket;

      if (ticketData.verifiedAtVenue) {
        return {
          success: false,
          alreadyAdmitted: true,
          ticket: ticketData,
          message: `⚠️ ALREADY ADMITTED! This pass was scanned on ${ticketData.admittedAt ? new Date(ticketData.admittedAt).toLocaleTimeString() : 'earlier'} by ${ticketData.admittedBy || 'crew'}.`,
        };
      }

      const updatePayload = {
        verifiedAtVenue: true,
        admittedAt: new Date().toISOString(),
        admittedBy: crewEmail,
        updatedAt: serverTimestamp(),
      };

      await updateDoc(doc(db, GTA6_TICKETS_COLLECTION, foundDoc.id), updatePayload);

      return {
        success: true,
        ticket: { ...ticketData, ...updatePayload },
        message: `✓ ADMITTED: ${ticketData.userName} (${ticketData.regNumber}) admitted to GTA VI Arena!`,
      };
    }

    // 2. Fallback: look up in samvitya_passholders (for passes generated directly from whitelist on vrgc.live)
    const buyersSnap = await getDocs(collection(db, SAMVITYA_BUYERS_COLLECTION));
    const matchedBuyer = buyersSnap.docs.find((d) => {
      const data = d.data() as Record<string, unknown>;
      const candidates = [
        d.id,
        data.regNumber,
        data.partnerRegNumber,
        data.vtopTransactionId,
        data.email,
        data.partnerEmail,
      ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim());

      return candidates.some(
        (c) => allQueryKeys.includes(c) || allUpperKeys.has(c.toUpperCase()) || allLowerKeys.has(c.toLowerCase())
      );
    });

    if (!matchedBuyer) {
      return {
        success: false,
        message: `No GTA 6 ticket or passholder found matching "${cleanQuery}". Check Reg No, Ticket ID, or VTOP Whitelist.`,
      };
    }

    const buyer = matchedBuyer.data() as Record<string, unknown>;
    const regNo = String(buyer.regNumber || '').trim().toUpperCase();
    const ticketId = String(buyer.vtopTransactionId || regNo || matchedBuyer.id).trim();
    const nowIso = new Date().toISOString();

    const newTicket: GeneratedGtaTicket = {
      ticketId,
      userEmail: String(buyer.email || '').trim().toLowerCase(),
      userName: String(buyer.name || 'Student').trim(),
      regNumber: regNo || String(buyer.email || '').trim(),
      vtopTransactionId: String(buyer.vtopTransactionId || 'VTOP Verified').trim(),
      eventTitle: 'Grand Theft Auto VI — SamVITya 2026',
      venue: 'Gaming Lab LC-005',
      issuedAt: nowIso,
      slotTime: [buyer.slotNumber ? `Slot #${buyer.slotNumber}` : '', buyer.slotDate || '', buyer.slotTime || '']
        .filter(Boolean)
        .join(' • ') || 'Assigned at Check-In',
      category: String(buyer.passType || 'Solo').trim(),
      qrPayload: '',
      verificationCode: regNo || ticketId,
      verifiedAtVenue: true,
      admittedAt: nowIso,
      admittedBy: crewEmail,
    };

    const ticketDocId = (regNo || ticketId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const existingAutoDoc = await getDoc(doc(db, GTA6_TICKETS_COLLECTION, ticketDocId));
    if (existingAutoDoc.exists() && existingAutoDoc.data()?.verifiedAtVenue) {
      const existingData = existingAutoDoc.data() as GeneratedGtaTicket;
      return {
        success: false,
        alreadyAdmitted: true,
        ticket: existingData,
        message: `⚠️ ALREADY ADMITTED! This pass was scanned on ${existingData.admittedAt ? new Date(existingData.admittedAt).toLocaleTimeString() : 'earlier'} by ${existingData.admittedBy || 'crew'}.`,
      };
    }

    await setDoc(doc(db, GTA6_TICKETS_COLLECTION, ticketDocId), {
      ...newTicket,
      ps5Allotted: buyer.ps5Allotted || '',
      partnerName: buyer.partnerName || '',
      partnerRegNumber: buyer.partnerRegNumber || '',
      updatedAt: serverTimestamp(),
    });

    // Best-effort mark checkedIn on passholder (succeeds for Admins; skipped silently for non-admin crew)
    try {
      await updateDoc(doc(db, SAMVITYA_BUYERS_COLLECTION, matchedBuyer.id), {
        checkedIn: true,
        checkedInAt: nowIso,
        checkedInBy: crewEmail,
      });
    } catch {
      // Non-admin club members cannot write to samvitya_passholders; gta6_event_tickets record is saved
    }

    const ps5Note = buyer.ps5Allotted ? ` • ${buyer.ps5Allotted}` : '';
    const slotNote = buyer.slotNumber ? ` • Slot #${buyer.slotNumber}` : '';
    return {
      success: true,
      ticket: newTicket,
      message: `✓ ADMITTED: ${newTicket.userName} (${newTicket.regNumber})${ps5Note}${slotNote} admitted to GTA VI Arena!`,
    };
  } catch (err: any) {
    console.error('Error admitting ticket:', err);
    return {
      success: false,
      message: `Error verifying ticket: ${err.message || 'Firestore query failed'}`,
    };
  }
}

export async function markPassholderAbsent(
  holder: SamvityaPassHolder,
  absent: boolean,
  crewEmail: string
): Promise<boolean> {
  try {
    const regNo = String(holder.regNumber || '').trim().toUpperCase();
    const email = String(holder.email || '').trim().toLowerCase();
    const ticketId = String(holder.vtopTransactionId || regNo || holder.id || '').trim();
    const ticketDocId = (regNo || ticketId || email).replace(/[^a-zA-Z0-9_-]/g, '_');
    const nowIso = new Date().toISOString();

    await setDoc(
      doc(db, GTA6_TICKETS_COLLECTION, ticketDocId),
      {
        ticketId: ticketId || ticketDocId,
        userEmail: email,
        userName: holder.name || 'Student',
        regNumber: regNo || email,
        vtopTransactionId: holder.vtopTransactionId || 'VTOP Verified',
        eventTitle: 'Grand Theft Auto VI — SamVITya 2026',
        venue: 'Gaming Lab LC-005',
        issuedAt: nowIso,
        slotTime: 'Assigned at Check-In',
        category: holder.passType || 'Solo',
        qrPayload: '',
        verificationCode: regNo || ticketId || ticketDocId,
        verifiedAtVenue: false,
        attendanceStatus: absent ? 'absent' : 'pending',
        markedAbsentAt: absent ? nowIso : null,
        markedAbsentBy: absent ? crewEmail : null,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    if (holder.id) {
      try {
        await updateDoc(doc(db, SAMVITYA_BUYERS_COLLECTION, holder.id), {
          absent,
          attendanceStatus: absent ? 'absent' : 'pending',
        });
      } catch {
        // Non-admin club members cannot write to samvitya_passholders; gta6_event_tickets record is saved
      }
    }

    return true;
  } catch (err) {
    console.error('Error marking passholder absent:', err);
    return false;
  }
}
