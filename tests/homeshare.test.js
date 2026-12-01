import { describe, it, expect } from 'vitest';
import { sabState, nzbgetState } from '../src/sources/homenzb.js';
import { smbAddress } from '../src/sources/clouddrive.js';

describe('home shares (SMB)', () => {
  it('reads the address however it is typed', () => {
    expect(smbAddress('192.168.1.20', 'Media')).toEqual({ host: '192.168.1.20', share: 'Media' });
    expect(smbAddress('smb://nas.local/Media/Audiobooks', '')).toEqual({ host: 'nas.local', share: 'Media' });
    expect(smbAddress('\\\\NAS\\Books', '')).toEqual({ host: 'NAS', share: 'Books' });
    expect(smbAddress(' nas.local ', '/Media/')).toEqual({ host: 'nas.local', share: 'Media' });
    expect(smbAddress('nas.local:4450', 'Media')).toEqual({ host: 'nas.local:4450', share: 'Media' });
  });
});

describe('home downloader states', () => {
  it('SABnzbd queue and history', () => {
    expect(sabState({ status: 'Downloading', mb: '600', mbleft: '200', percentage: '66' }, false)).toEqual({ state: 'downloading', pct: 66, sizeMB: 600, leftMB: 200, note: '' });
    expect(sabState({ status: 'Paused', mb: '10', mbleft: '10', percentage: '0' }, false).note).toBe('Paused');
    expect(sabState({ status: 'Queued' }, false).state).toBe('queued');
    expect(sabState({ status: 'Completed' }, true).state).toBe('done');
    expect(sabState({ status: 'Extracting' }, true)).toEqual({ state: 'working', pct: 100, note: 'Extracting' });
    expect(sabState({ status: 'Failed', fail_message: 'Repair failed' }, true)).toEqual({ state: 'failed', pct: 0, note: 'Repair failed' });
  });
  it('NZBGet groups and history', () => {
    expect(nzbgetState({ Status: 'DOWNLOADING', FileSizeMB: 400, RemainingSizeMB: 100 }, false)).toEqual({ state: 'downloading', pct: 75, sizeMB: 400, leftMB: 100, note: '' });
    expect(nzbgetState({ Status: 'PP_UNPACKING', FileSizeMB: 400, RemainingSizeMB: 0 }, false).state).toBe('working');
    expect(nzbgetState({ Status: 'PAUSED', FileSizeMB: 4, RemainingSizeMB: 4 }, false)).toMatchObject({ state: 'queued', note: 'Paused' });
    expect(nzbgetState({ Status: 'SUCCESS/ALL' }, true).state).toBe('done');
    expect(nzbgetState({ Status: 'FAILURE/PAR' }, true)).toEqual({ state: 'failed', pct: 0, note: 'Failed (par)' });
  });
});
