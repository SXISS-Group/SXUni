use keyring_core::{CredentialStore, Entry, Error, Result};
use std::sync::Arc;

pub struct Vault {
    service: String,
    store: Arc<CredentialStore>,
    #[cfg(target_os = "windows")]
    local_persistence: bool,
}

impl Vault {
    #[cfg(any(target_os = "windows", target_os = "android"))]
    pub fn platform(service: impl Into<String>) -> Result<Self> {
        #[cfg(target_os = "windows")]
        let store = windows_native_keyring_store::Store::new()?;
        #[cfg(target_os = "android")]
        let store = android_native_keyring_store::Store::new()?;
        #[cfg(target_os = "windows")]
        return Ok(Self { service: service.into(), store, local_persistence: true });
        #[cfg(target_os = "android")]
        Ok(Self::with_store(service, store))
    }

    pub fn with_store(service: impl Into<String>, store: Arc<CredentialStore>) -> Self {
        Self {
            service: service.into(),
            store,
            #[cfg(target_os = "windows")]
            local_persistence: false,
        }
    }

    fn entry(&self, name: &str) -> Result<Entry> {
        #[cfg(target_os = "windows")]
        if self.local_persistence {
            let modifiers = std::collections::HashMap::from([("persistence", "Local")]);
            return Entry::new_in_store_with_modifiers(&self.store, &self.service, name, &modifiers);
        }
        Entry::new_in_store(&self.store, &self.service, name)
    }

    pub fn put(&self, name: &str, value: &str) -> Result<()> {
        self.entry(name)?.set_password(value)
    }

    pub fn get(&self, name: &str) -> Result<Option<String>> {
        match self.entry(name)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub fn remove(&self, name: &str) -> Result<()> {
        match self.entry(name)?.delete_credential() {
            Err(Error::NoEntry) => Ok(()),
            result => result,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn memory_store_round_trip_and_namespace_isolation() {
        let store: Arc<CredentialStore> = keyring_core::mock::Store::new().unwrap();
        let first = Vault::with_store("first.synthetic", store.clone());
        let other = Vault::with_store("other.synthetic", store);
        first.put("test", "synthetic credential").unwrap();
        assert_eq!(first.get("test").unwrap().as_deref(), Some("synthetic credential"));
        assert_eq!(other.get("test").unwrap(), None);
        first.remove("test").unwrap();
        first.remove("test").unwrap();
        assert_eq!(first.get("test").unwrap(), None);
    }
}
