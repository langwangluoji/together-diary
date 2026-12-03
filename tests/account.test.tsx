// @vitest-environment jsdom
import React from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { AccountPanel } from '../src/components/AccountPanel';
const api = vi.hoisted(() => ({ signUp: vi.fn(), resend: vi.fn(), signIn: vi.fn() }));
vi.mock('../src/lib/cloud', () => ({ cloud: { auth: api }, throwError: (e: any) => { if(e) throw e; }, authReturn: '' }));
vi.mock('../src/lib/store', () => ({ useDiary: () => ({ configured:true, user:null, signIn:api.signIn }) }));
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });
it('keeps signup confirmation distinct from a passwordless email request', async () => {
  api.signUp.mockResolvedValue({error:null}); api.resend.mockResolvedValue({error:null});
  render(<AccountPanel />);
  fireEvent.click(screen.getByRole('button', {name:'注册',exact:true}));
  fireEvent.change(screen.getByLabelText('邮箱'),{target:{value:'pair@example.com'}});
  fireEvent.change(screen.getByLabelText('密码'),{target:{value:'long-password-123'}});
  fireEvent.submit(screen.getByRole('button',{name:'注册并发送验证邮件'}).closest('form')!);
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Confirm your mail'));
  fireEvent.click(screen.getByRole('button',{name:'登录',exact:true}));
  expect(screen.getByRole('button',{name:'重新发送注册验证邮件'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'重新发送注册验证邮件'}));
  await waitFor(() => expect(api.resend).toHaveBeenCalledWith(expect.objectContaining({type:'signup',email:'pair@example.com'})));
  expect(api.signIn).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('使用邮件链接或验证码登录'));
  expect((screen.getByRole('button',{name:'发送登录邮件'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'已在其他设备完成验证'}));
  expect((screen.getByRole('button',{name:'发送登录邮件'}) as HTMLButtonElement).disabled).toBe(false);
});
