import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { getCapabilities } from '../services/api';
import { AppError } from '../../../shared/errors';
import type { ErrorCode } from '../../../shared/types';
import { DubbingSession } from '../features/dubbing/session';
import type { TabAudioCapture } from '../audio/capture';
import type { AudioPlayer } from '../audio/player';
vi.mock('../services/api',()=>({getCapabilities:vi.fn(async()=>({providers:[{id:'gemini',configured:false,reason:'missingKey',languages:['fa','en'],mode:'live'},{id:'groq-browser',configured:false,reason:'missingKey',languages:['fa','en'],mode:'chunked'},{id:'groq-piper',configured:false,reason:'missingKey',languages:[],mode:'chunked'}],csrf:'safe-test',sessionCapMinutes:10,model:'test',quotaRemaining:null}))}));
vi.mock('../audio/capture',()=>({browserSupport:()=>null,markAppTab:()=>{}}));
beforeEach(()=>{localStorage.clear();document.documentElement.lang='fa';});
it('renders useful setup without credentials, unknown quota and a disabled real Start',async()=>{render(<App/>);await screen.findByText('راه‌اندازی محلی را کامل کن');expect(screen.getByRole('button',{name:'شروع دوبله'})).toBeDisabled();expect(screen.getByText('نامشخص')).toBeInTheDocument();expect(screen.queryByRole('textbox')).not.toBeInTheDocument();});
it('changes all interface text and direction independently from target speech',async()=>{render(<App/>);await screen.findByText('راه‌اندازی محلی را کامل کن');fireEvent.click(screen.getByRole('button',{name:'EN'}));await waitFor(()=>expect(document.documentElement.dir).toBe('ltr'));expect(screen.getByRole('heading',{name:'Hear it in your language.'})).toBeInTheDocument();expect(screen.getByRole('button',{name:/Persian/})).toHaveAttribute('aria-pressed','true');expect(screen.getByRole('button',{name:'Start dubbing'})).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Change theme'}));expect(document.documentElement.dataset.theme).toBe('light');fireEvent.click(screen.getByRole('button',{name:'فارسی'}));expect(document.documentElement.dir).toBe('rtl');});
it('first-run guide is dismissible and can be reopened without resetting audio choices',async()=>{render(<App/>);await screen.findByText('راه‌اندازی محلی را کامل کن');fireEvent.click(screen.getByRole('button',{name:'متوجه شدم'}));expect(screen.queryByText('برای اولین دوبله آماده‌ای؟')).not.toBeInTheDocument();fireEvent.click(screen.getByRole('button',{name:'چک‌لیست شروع'}));expect(screen.getByText('برای اولین دوبله آماده‌ای؟')).toBeInTheDocument();fireEvent.change(screen.getByLabelText('موتور ترجمه'),{target:{value:'groq-browser'}});expect(screen.getByText('صدای مناسب در مرورگر موجود نیست؛ Gemini یا Piper را انتخاب کن.')).toBeInTheDocument();expect(screen.getByRole('button',{name:'تست صدای مرورگر'})).toBeDisabled();});

function errorController(code: ErrorCode) {
 const player={unlock:vi.fn().mockResolvedValue(undefined),stop:vi.fn(),setVolume:vi.fn(),flush:vi.fn(),depthMs:0,level:0,dropped:0};
 const capture={attach:vi.fn().mockResolvedValue(undefined),stop:vi.fn(),inputRate:48000,channels:1,track:'live'};
 const engine={connect:vi.fn().mockRejectedValue(new AppError(code)),stop:vi.fn(),sendAudio:vi.fn(),setVolume:vi.fn()};
 return new DubbingSession({select:()=>code==='PERMISSION'?Promise.reject(new AppError(code,false,'info')):Promise.resolve({getTracks:()=>[]} as unknown as MediaStream),player:()=>player as unknown as AudioPlayer,capture:()=>capture as unknown as TabAudioCapture,engine:()=>engine});
}
it.each(['PERMISSION','NO_AUDIO','MODEL','REGION','QUOTA'] as const)('renders %s with recovery and usable Stop lifecycle (MOCK)',async code=>{
 vi.mocked(getCapabilities).mockResolvedValueOnce({providers:[{id:'gemini',configured:true,reason:'ready',languages:['fa','en'],mode:'live'}],csrf:'safe-test',sessionCapMinutes:10,model:'test',quotaRemaining:null});
 render(<App controller={errorController(code)}/>);
 const start=screen.getByRole('button',{name:'شروع دوبله'});await waitFor(()=>expect(start).toBeEnabled());fireEvent.click(start);
 expect((await screen.findAllByText(code)).length).toBeGreaterThan(0);expect(screen.getByRole('button',{name:'تلاش دوباره'})).toBeEnabled();expect(screen.getByRole('button',{name:'توقف دوبله'})).toBeDisabled();expect(start).toBeEnabled();
});
