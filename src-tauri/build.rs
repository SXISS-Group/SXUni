fn main() {
    let root = std::path::PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap());
    let directory = std::env::var_os("SXUNI_ARIA_PERSONA_DIR")
        .map(std::path::PathBuf::from)
        .map(|path| if path.is_absolute() { path } else { root.join("..").join(path) })
        .unwrap_or_else(|| root.join("../Личность Арии"));
    println!("cargo:rerun-if-env-changed=SXUNI_ARIA_PERSONA_DIR");
    let parts: Vec<_> = ["ARIA-CORE.md", "ARIA-SXUNI.md", "VERSION"].iter().map(|name| {
        let path = directory.join(name);
        println!("cargo:rerun-if-changed={}", path.display());
        std::fs::read_to_string(path).ok().filter(|value| !value.trim().is_empty())
    }).collect();
    let persona = match parts.as_slice() {
        [Some(core), Some(context), Some(_)] => format!("{}\n\n{}", core.trim(), context.trim()),
        _ => String::new(),
    };
    let output = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    std::fs::write(output.join("aria-persona.txt"), persona).expect("write local Aria persona");
    tauri_build::build()
}
