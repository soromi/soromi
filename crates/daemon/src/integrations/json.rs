//! A JSON object changed one member at a time, every other byte of its members kept: their order,
//! their numbers as written, and whatever Soromi knows nothing of.

use std::fmt;

use serde::de::{MapAccess, Visitor};
use serde::{Deserialize, Deserializer};
use serde_json::value::RawValue;

/// The members of an object, in order, each value as its own text.
#[derive(Debug, Clone, Default)]
pub struct Members(Vec<(String, String)>);

impl Members {
    /// Reads an object; blank text is an empty one.
    pub fn parse(text: &str) -> anyhow::Result<Self> {
        if text.trim().is_empty() {
            return Ok(Self::default());
        }
        Ok(serde_json::from_str(text.trim_start_matches('\u{feff}'))?)
    }

    pub fn get(&self, key: &str) -> Option<&str> {
        self.0
            .iter()
            .rev()
            .find(|(name, _)| name == key)
            .map(|(_, text)| text.as_str())
    }

    pub fn iter(&self) -> impl Iterator<Item = (&str, &str)> {
        self.0
            .iter()
            .map(|(key, text)| (key.as_str(), text.as_str()))
    }

    /// Sets a member in its place, or at the end.
    pub fn set(&mut self, key: &str, text: String) {
        match self.0.iter_mut().rev().find(|(name, _)| name == key) {
            Some(member) => member.1 = text,
            None => self.0.push((key.to_string(), text)),
        }
    }

    pub fn remove(&mut self, key: &str) -> bool {
        let before = self.0.len();
        self.0.retain(|(name, _)| name != key);
        self.0.len() != before
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    /// The object's text, as it sits `depth` objects deep in its file.
    pub fn text(&self, depth: usize) -> String {
        if self.0.is_empty() {
            return "{}".to_string();
        }
        let pad = "  ".repeat(depth + 1);
        let members: Vec<String> = self
            .0
            .iter()
            .map(|(key, text)| {
                let key = serde_json::Value::String(key.clone());
                format!("{pad}{key}: {text}")
            })
            .collect();
        format!("{{\n{}\n{}}}", members.join(",\n"), "  ".repeat(depth))
    }
}

impl<'de> Deserialize<'de> for Members {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Read;
        impl<'de> Visitor<'de> for Read {
            type Value = Members;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("an object")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Members, A::Error> {
                let mut members = Vec::new();
                while let Some((key, value)) = map.next_entry::<String, Box<RawValue>>()? {
                    members.push((key, value.get().to_string()));
                }
                Ok(Members(members))
            }
        }
        deserializer.deserialize_map(Read)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_change_leaves_every_other_byte() {
        let file = "{\n  \"z\": 1.10,\n  \"a\": {\n    \"big\": 12345678901234567890123,\n    \"é\\u0041\": []\n  },\n  \"m\": {}\n}";
        let mut members = Members::parse(file).unwrap();
        assert_eq!(members.text(0), file);
        members.set("m", "true".into());
        assert_eq!(members.text(0), file.replace("\"m\": {}", "\"m\": true"));
        assert!(members.remove("m") && !members.remove("m"));
        assert_eq!(Members::parse(" ").unwrap().text(0), "{}");
        assert!(Members::parse("[1]").is_err());
        assert!(Members::parse("{\"a\":").is_err());
    }
}
