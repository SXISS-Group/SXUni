use std::{net::SocketAddr, time::Duration};

const TLS_HOST: &str = "sx-sync.local";

pub fn pairing_client(peer: SocketAddr, certificate: &str) -> Result<(reqwest::Client, String), String> {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
    if certificate.len() > 4096 {
        return Err("Сертификат сопряжения превышает допустимый размер".into());
    }
    let der = URL_SAFE_NO_PAD.decode(certificate.trim())
        .map_err(|_| "Некорректный сертификат сопряжения".to_string())?;
    let certificate = reqwest::Certificate::from_der(&der)
        .map_err(|_| "Не удалось прочитать сертификат сопряжения".to_string())?;
    let client = reqwest::Client::builder()
        .https_only(true)
        .tls_built_in_root_certs(false)
        .add_root_certificate(certificate)
        .resolve(TLS_HOST, peer)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(10))
        .build().map_err(|_| "Не удалось настроить TLS".to_string())?;
    Ok((client, format!("https://{TLS_HOST}:{}", peer.port())))
}

pub struct Identity {
    cert: Vec<u8>,
    key: Vec<u8>,
}

impl Identity {
    pub fn generate() -> Result<Self, String> {
        let identity = rcgen::generate_simple_self_signed(vec![TLS_HOST.to_owned()])
            .map_err(|error| error.to_string())?;
        Ok(Self {
            cert: identity.cert.der().to_vec(),
            key: identity.signing_key.serialize_der(),
        })
    }

    pub fn from_encoded(certificate: &str, private_key: &str) -> Result<Self, String> {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
        let cert = URL_SAFE_NO_PAD.decode(certificate).map_err(|error| error.to_string())?;
        let key = URL_SAFE_NO_PAD.decode(private_key).map_err(|error| error.to_string())?;
        Ok(Self { cert, key })
    }

    pub fn encoded_private_key(&self) -> String {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
        URL_SAFE_NO_PAD.encode(&self.key)
    }

    pub fn pairing_certificate(&self) -> String {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
        URL_SAFE_NO_PAD.encode(&self.cert)
    }

    pub async fn into_server_config(self) -> std::io::Result<axum_server::tls_rustls::RustlsConfig> {
        axum_server::tls_rustls::RustlsConfig::from_der(vec![self.cert], self.key).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{routing::get, Router};

    #[tokio::test]
    async fn tls_accepts_only_the_transferred_identity() {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
        let identity = rcgen::generate_simple_self_signed(vec![TLS_HOST.into()]).unwrap();
        let other = rcgen::generate_simple_self_signed(vec![TLS_HOST.into()]).unwrap();
        let cert = identity.cert.der().to_vec();
        let config = axum_server::tls_rustls::RustlsConfig::from_der(
            vec![cert.clone()], identity.signing_key.serialize_der(),
        ).await.unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let service = Router::new().route("/", get(|| async { "ok" }));
        let server = axum_server::from_tcp_rustls(listener, config).unwrap();
        let task = tokio::spawn(server.serve(service.into_make_service()));
        let (client, origin) = pairing_client(address, &URL_SAFE_NO_PAD.encode(cert)).unwrap();
        assert_eq!(client.get(&origin).send().await.unwrap().text().await.unwrap(), "ok");
        let (untrusted, _) = pairing_client(address, &URL_SAFE_NO_PAD.encode(other.cert.der())).unwrap();
        assert!(untrusted.get(origin).send().await.is_err());
        task.abort();
    }
}
