import {it,expect} from 'vitest';
import {parseLoginInput} from '../desktop/login.mjs';
const origin='https://example.supabase.co';
it('accepts original Sign in URL without requiring a visible OTP or redirect tokens',()=>{
 expect(parseLoginInput(origin,'me@example.com',origin+'/auth/v1/verify?token='+ 'a'.repeat(64)+'&type=magiclink&redirect_to=https%3A%2F%2Flangwangluoji.github.io%2Ftogether-diary%2F')).toEqual({type:'verify',body:{token_hash:'a'.repeat(64),type:'magiclink'}});
});
it('still accepts numeric email OTP',()=>{expect(parseLoginInput(origin,'me@example.com','123456')).toEqual({type:'verify',body:{email:'me@example.com',token:'123456',type:'email'}});});
it('rejects other projects, recovery links and missing link tokens without leaking the input',()=>{
 for(const link of ['https://elsewhere.supabase.co/auth/v1/verify?token=private&type=magiclink',origin+'/auth/v1/verify?token=private&type=recovery',origin+'/auth/v1/verify?type=magiclink']){
  expect(()=>parseLoginInput(origin,'me@example.com',link)).toThrow();
  try{parseLoginInput(origin,'me@example.com',link);}catch(e){expect(e.message).not.toContain('private');}
 }
});
