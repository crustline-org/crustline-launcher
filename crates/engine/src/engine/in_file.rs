//! The player on systems without the service: the launcher holds the secret in
//! a file. On Windows this is left out, so no launcher can do it there.

use crustline_client::profile::Profile;
use crustline_core::phrase::Entropy;
use crustline_net::random;
use zeroize::Zeroizing;

use super::Engine;
use crate::problem::{Code, Result};
use crate::protection;

impl Engine {
    /// Creates a player. Its [phrase](Self::phrase) should be shown next.
    pub async fn create_player(&self) -> Result<()> {
        self.add_player(Entropy::new(random()?), false).await
    }

    pub async fn restore_player(&self, phrase: &str) -> Result<()> {
        let words: Vec<_> = phrase.split_whitespace().map(str::to_lowercase).collect();
        let phrase = Zeroizing::new(words.join(" "));
        let secret = Entropy::from_phrase(&phrase).map_err(|_| Code::WrongPhrase)?;
        self.add_player(secret, true).await
    }

    async fn add_player(&self, secret: Entropy, phrase_saved: bool) -> Result<()> {
        let network = self.network()?;
        let _files = self.files.lock().await;
        let path = self.profile_path();
        if path.exists() {
            return Err(Code::PlayerExists.into());
        }
        Profile::create_protected(&path, network, secret, protection::of_this_system())?;
        let mut settings = self.settings()?;
        settings.phrase_saved = phrase_saved;
        settings.write(&self.settings_path())?;
        Ok(())
    }

    /// The recovery phrase, which is the only way to another computer.
    pub async fn phrase(&self) -> Result<Zeroizing<String>> {
        let _files = self.files.lock().await;
        let profile = self.profile()?;
        Ok(profile.secret().ok_or(Code::NoPlayer)?.to_phrase())
    }
}
