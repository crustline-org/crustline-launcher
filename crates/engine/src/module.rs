//! Loads the module of a server owner into a layer that cannot do it itself.
//!
//! The layer is created suspended, and its own main thread loads the module
//! before the first instruction of the layer, as Windows loads any library.
#![cfg_attr(windows, allow(unsafe_code))]

use std::io;
use std::path::Path;

use tokio::process::{Child, Command};

/// Starts a program that has the module from the beginning.
#[cfg(not(windows))]
pub fn start_with(_command: &mut Command, _module: &Path) -> io::Result<Child> {
    Err(io::Error::other(
        "this layer cannot load the module by itself, and the launcher can do it only on Windows",
    ))
}

#[cfg(windows)]
pub fn start_with(command: &mut Command, module: &Path) -> io::Result<Child> {
    use windows_sys::Win32::System::Threading::CREATE_SUSPENDED;

    let module = std::path::absolute(module)?;
    command.creation_flags(CREATE_SUSPENDED);
    let mut child = command.spawn()?;
    if let Err(error) = windows::load(&child, &module) {
        // It has not run yet, so nothing is lost.
        let _ = child.start_kill();
        return Err(error);
    }
    Ok(child)
}

#[cfg(windows)]
mod windows {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use std::ptr::null;

    use windows_sys::Win32::Foundation::{HANDLE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::Debug::WriteProcessMemory;
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, TH32CS_SNAPTHREAD, THREADENTRY32, Thread32First, Thread32Next,
    };
    use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
    use windows_sys::Win32::System::Memory::{
        MEM_COMMIT, MEM_RESERVE, PAGE_READWRITE, VirtualAllocEx,
    };
    use windows_sys::Win32::System::Threading::{
        OpenThread, QueueUserAPC, ResumeThread, THREAD_SET_CONTEXT, THREAD_SUSPEND_RESUME,
    };

    use super::*;

    /// The child has to be suspended. It runs afterwards.
    pub fn load(child: &Child, module: &Path) -> io::Result<()> {
        let ended = || io::Error::other("the layer has ended");
        let process = child.raw_handle().ok_or_else(ended)?;
        let path = wide(module.as_os_str());
        let size = path.len() * size_of::<u16>();
        // SAFETY: the handle is that of our child. The memory belongs to the
        // child and stays allocated, because nobody learns when it was read.
        let remote = unsafe {
            let kind = MEM_COMMIT | MEM_RESERVE;
            VirtualAllocEx(process, null(), size, kind, PAGE_READWRITE)
        };
        check(!remote.is_null())?;
        let mut written = 0;
        // SAFETY: copies `size` bytes from `path` into memory of that size.
        let is_done = unsafe {
            WriteProcessMemory(process, remote, path.as_ptr().cast(), size, &mut written)
        };
        check(is_done != 0 && written == size)?;

        let thread = first_thread(child.id().ok_or_else(ended)?)?;
        let thread: HANDLE = thread.as_raw_handle();
        let kernel = wide("kernel32.dll".as_ref());
        // SAFETY: every process has this library, and it is at the same address
        // in all of them until the next start of Windows. `LoadLibraryW` takes
        // one pointer, as a queued call does. Its result is not used.
        unsafe {
            let library = GetModuleHandleW(kernel.as_ptr());
            let function = GetProcAddress(library, c"LoadLibraryW".as_ptr().cast());
            check(function.is_some())?;
            type LoadLibrary = Option<unsafe extern "system" fn() -> isize>;
            type Call = Option<unsafe extern "system" fn(usize)>;
            let call = std::mem::transmute::<LoadLibrary, Call>(function);
            check(QueueUserAPC(call, thread, remote as usize) != 0)?;
            check(ResumeThread(thread) != u32::MAX)
        }
    }

    /// A suspended process has only its main thread.
    fn first_thread(process: u32) -> io::Result<OwnedHandle> {
        // SAFETY: the handles are checked and closed by their owners, and the
        // entry has its size, as the functions demand.
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
            check(snapshot != INVALID_HANDLE_VALUE)?;
            let snapshot = OwnedHandle::from_raw_handle(snapshot);
            let mut entry = THREADENTRY32 {
                dwSize: size_of::<THREADENTRY32>() as u32,
                ..Default::default()
            };
            let mut is_more = Thread32First(snapshot.as_raw_handle(), &mut entry) != 0;
            while is_more && entry.th32OwnerProcessID != process {
                is_more = Thread32Next(snapshot.as_raw_handle(), &mut entry) != 0;
            }
            check(is_more)?;
            let rights = THREAD_SET_CONTEXT | THREAD_SUSPEND_RESUME;
            let thread: *mut c_void = OpenThread(rights, 0, entry.th32ThreadID);
            check(!thread.is_null())?;
            Ok(OwnedHandle::from_raw_handle(thread))
        }
    }

    fn wide(text: &std::ffi::OsStr) -> Vec<u16> {
        text.encode_wide().chain([0]).collect()
    }

    fn check(is_right: bool) -> io::Result<()> {
        if is_right {
            Ok(())
        } else {
            Err(io::Error::last_os_error())
        }
    }

    #[cfg(test)]
    mod tests {
        use std::process::Stdio;

        use super::*;

        /// A library of Windows that `ping` does not use stands for the module.
        #[tokio::test]
        async fn a_program_starts_with_the_module() {
            let system = std::env::var_os("SystemRoot").unwrap();
            let system = Path::new(&system).join("System32");
            let mut command = Command::new(system.join("ping.exe"));
            command.args(["-n", "8", "127.0.0.1"]).stdout(Stdio::null());
            let mut child = start_with(&mut command, &system.join("msimg32.dll")).unwrap();
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
            let list = Command::new(system.join("tasklist.exe"))
                .args(["/m", "msimg32.dll", "/fi"])
                .arg(format!("PID eq {}", child.id().unwrap()))
                .output();
            let list = String::from_utf8_lossy(&list.await.unwrap().stdout).into_owned();
            assert!(list.to_lowercase().contains("ping.exe"), "{list}");
            assert!(child.wait().await.unwrap().success());
        }
    }
}
