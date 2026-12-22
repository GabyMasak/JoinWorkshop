use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn compare(left: &str, right: &str, operator: &str) -> bool {
    match operator {
        "=" => left == right,
        "!=" | "<>" => left != right,
        ">" | "<" | ">=" | "<=" => {
            let (Ok(a), Ok(b)) = (left.parse::<f64>(), right.parse::<f64>()) else { return false; };
            match operator { ">" => a > b, "<" => a < b, ">=" => a >= b, _ => a <= b }
        },
        _ => false,
    }
}

#[wasm_bindgen]
pub fn is_equijoin(operator: &str) -> bool { operator == "=" }
