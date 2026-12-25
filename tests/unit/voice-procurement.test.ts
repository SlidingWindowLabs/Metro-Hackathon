import { describe, expect, it } from 'vitest';
import {
  parseBuyerVoiceTranscript,
  parseSupplierVoiceTranscript,
} from '@/lib/voice-procurement';

const NOW = Date.parse('2026-12-25T10:00:00.000Z');

describe('Voice-first multilingual procurement agent parser', () => {
  it('parses Hindi-English mixed factory speech into structured buyer request', () => {
    const parsed = parseBuyerVoiceTranscript(
      'Bhai, press machine ka bearing kharab ho gaya hai. 6205 ka hai, rubber seal wala. Do piece chahiye, ek ghante ke andar.',
      NOW,
    );

    expect(parsed.partNumber).toBe('6205-2RS');
    expect(parsed.category).toBe('Bearings');
    expect(parsed.quantity).toBe(2);
    expect(parsed.urgency).toBe('now');
    expect(parsed.machineRef).toBe('Press machine');
    expect(parsed.neededByLocal).toBeTruthy();
    expect(parsed.partText?.toLowerCase()).toContain('6205-2rs');
  });

  it('parses Marathi breakdown request with brand, code, quantity, time, and MIDC area', () => {
    const parsed = parseBuyerVoiceTranscript(
      'CNC lathe cha Siemens 3RT2026 contactor gela aahe. Don piece pahije, don taasaat Bhosari MIDC madhe.',
      NOW,
    );

    expect(parsed.manufacturer).toBe('Siemens');
    expect(parsed.partNumber).toBe('3RT2026');
    expect(parsed.category).toBe('Contactors and relays');
    expect(parsed.quantity).toBe(2);
    expect(parsed.urgency).toBe('now');
    expect(parsed.area).toBe('Bhosari MIDC');
    expect(parsed.machineRef).toBe('CNC lathe');
  });

  it('parses Devanagari script and digits cleanly', () => {
    const parsed = parseBuyerVoiceTranscript(
      '२ पीस 6205 बेअरिंग पाहिजे १ तासात',
      NOW,
    );

    expect(parsed.quantity).toBe(2);
    expect(parsed.partNumber).toBe('6205');
    expect(parsed.category).toBe('Bearings');
    expect(parsed.urgency).toBe('now');
  });

  it('parses Hinglish and Marathi supplier offer dictations and declines', () => {
    const haveHi = parseSupplierVoiceTranscript(
      'Haan hai, 5 piece new sealed stock mein hai. Price 480 rupay per piece, 30 minute mein pickup ready ho jayega.',
      NOW,
    );
    expect(haveHi.decision).toBe('have');
    expect(haveHi.quantityAvailable).toBe(5);
    expect(haveHi.unitPriceInr).toBe(480);
    expect(haveHi.condition).toBe('new_sealed');
    expect(haveHi.deliveryMode).toBe('pickup');
    expect(haveHi.readyByLocal).toBeTruthy();

    const haveMr = parseSupplierVoiceTranscript(
      'Ho aahe, char piece navin sealed aahe, rate 650 rupaye, ek taasaat delivery milel.',
      NOW,
    );
    expect(haveMr.decision).toBe('have');
    expect(haveMr.quantityAvailable).toBe(4);
    expect(haveMr.unitPriceInr).toBe(650);
    expect(haveMr.deliveryMode).toBe('delivery');

    const decline = parseSupplierVoiceTranscript(
      'Nahi hai bhai, stock khatam hai.',
      NOW,
    );
    expect(decline.decision).toBe('decline');
  });
});
