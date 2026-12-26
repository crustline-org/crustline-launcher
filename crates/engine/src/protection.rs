//! Keeps the file of the player encrypted where the system offers it.

use crustline_client::profile::Protection;

/// On Windows, only the same account of the same computer can read the file.
/// On other systems, only the permissions of the file protect it.
pub fn of_this_system() -> Box<dyn Protection> {
    #[cfg(windows)]
    return Box::new(windows::Account);
    #[cfg(not(windows))]
    return Box::new(crustline_client::profile::Unprotected);
}

#[cfg(windows)]
mod windows {
    //! The Data Protection API is a C interface.
    #![allow(unsafe_code)]

    use std::ptr::{null, null_mut};

    use anyhow::{Context, Result, ensure};
    use crustline_client::profile::Protection;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
    };
    use zeroize::{Zeroize, Zeroizing};

    pub struct Account;

    impl Protection for Account {
        fn seal(&self, plain: &[u8]) -> Result<Vec<u8>> {
            let input = blob(plain)?;
            let mut output = empty();
            // SAFETY: `input` describes `plain`, which the function only reads.
            // The optional parameters may be null, and `output` is valid.
            let is_done = unsafe {
                CryptProtectData(
                    &input,
                    null(),
                    null(),
                    null(),
                    null(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut output,
                )
            };
            ensure!(is_done != 0, std::io::Error::last_os_error());
            Ok(take(output).to_vec())
        }

        fn unseal(&self, sealed: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
            let input = blob(sealed)?;
            let mut output = empty();
            // SAFETY: as in `seal`.
            let is_done = unsafe {
                CryptUnprotectData(
                    &input,
                    null_mut(),
                    null(),
                    null(),
                    null(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut output,
                )
            };
            ensure!(is_done != 0, std::io::Error::last_os_error());
            Ok(take(output))
        }
    }

    fn blob(bytes: &[u8]) -> Result<CRYPT_INTEGER_BLOB> {
        Ok(CRYPT_INTEGER_BLOB {
            cbData: bytes.len().try_into().context("too much to encrypt")?,
            pbData: bytes.as_ptr().cast_mut(),
        })
    }

    fn empty() -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: null_mut(),
        }
    }

    /// Copies the result of a successful call and frees the original.
    fn take(output: CRYPT_INTEGER_BLOB) -> Zeroizing<Vec<u8>> {
        // SAFETY: after a success, the blob describes memory that belongs to
        // the caller until it is freed with `LocalFree`, which happens once.
        unsafe {
            let bytes = std::slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
            let copy = Zeroizing::new(bytes.to_vec());
            bytes.zeroize();
            LocalFree(output.pbData.cast());
            copy
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn windows_gives_the_secret_back_and_notices_changes() {
            let mut sealed = Account.seal(b"secret of the player").unwrap();
            assert!(!sealed.windows(6).any(|part| part == b"secret"));
            assert_eq!(**Account.unseal(&sealed).unwrap(), *b"secret of the player");
            let last = sealed.len() - 1;
            sealed[last] ^= 1;
            assert!(Account.unseal(&sealed).is_err());
        }
    }
}
