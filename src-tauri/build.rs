fn main() {
    let root = std::path::PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap());
    let configured = std::env::var_os("SXUNI_ARIA_PERSONA_DIR");
    let required = configured.is_some() || std::env::var_os("SXUNI_REQUIRE_ARIA_PERSONA").is_some();
    let directory = configured
        .map(std::path::PathBuf::from)
        .map(|path| if path.is_absolute() { path } else { root.join("..").join(path) })
        .unwrap_or_else(|| root.join("../Личность Арии"));
    println!("cargo:rerun-if-env-changed=SXUNI_ARIA_PERSONA_DIR");
    println!("cargo:rerun-if-env-changed=SXUNI_REQUIRE_ARIA_PERSONA");
    let parts: Vec<_> = ["ARIA-CORE.md", "ARIA-SXUNI.md", "VERSION"].iter().map(|name| {
        let path = directory.join(name);
        println!("cargo:rerun-if-changed={}", path.display());
        match std::fs::read_to_string(path) {
            Ok(value) if !value.trim().is_empty() => Some(value),
            problem if required => panic!("Aria persona: {name} must be a non-empty UTF-8 file ({})",
                problem.err().map(|error| error.to_string()).unwrap_or_else(|| "empty file".into())),
            _ => None,
        }
    }).collect();
    let persona = match parts.as_slice() {
        [Some(core), Some(context), Some(version)] => {
            let version = version.trim();
            if version.split('.').count() != 3 || !version.split('.').all(|part| part.parse::<u32>().is_ok()) {
                panic!("Aria persona VERSION must use major.minor.patch");
            }
            format!("{}\n\n{}", core.trim(), context.trim())
        }
        _ => String::new(),
    };
    let output = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    std::fs::write(output.join("aria-persona.txt"), persona).expect("write local Aria persona");
    tauri_build::build()
}
