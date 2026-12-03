import type {Backup} from './model';
export type BackupDirectory = FileSystemDirectoryHandle & {
 queryPermission:(options:{mode:'readwrite'})=>Promise<PermissionState>;
 requestPermission:(options:{mode:'readwrite'})=>Promise<PermissionState>;
};
export const folderPicker = (globalThis as unknown as {showDirectoryPicker?:
 (options:{mode:'readwrite';id:string})=>Promise<BackupDirectory>}).showDirectoryPicker;
export async function writeFolderBackup(folder:BackupDirectory, namespace:string, backup:Backup, isCurrent:()=>boolean) {
 if(!/^[a-zA-Z0-9-]+$/.test(namespace)) throw new Error('备份账号标识无效');
 if(await folder.queryPermission({mode:'readwrite'})!=='granted') throw new Error('请点击“恢复文件夹授权”后继续备份');
 if(!isCurrent()) throw new Error('账号或备份设置已变化，已停止写入');
 const appFolder=await folder.getDirectoryHandle('两人日记备份',{create:true});
 const accountFolder=await appFolder.getDirectoryHandle(namespace,{create:true});
 const file=await accountFolder.getFileHandle('完整备份.json',{create:true});
 // Writable uses a temporary file, atomically committed by close().
 const stream=await file.createWritable();
 try {
   await stream.write(JSON.stringify(backup));
   if(!isCurrent()) throw new Error('账号或备份设置已变化，已停止写入');
   await stream.close();
 } catch(error) {await stream.abort().catch(()=>{});throw error;}
}
