//! The list of servers that the player sees.

use std::collections::BTreeMap;

use crustline_client::catalog;
use crustline_client::hubs::Found;
use crustline_client::profile::Profile;
use crustline_core::announcement::{Announcement, Endpoint, Purpose, Transport};
use crustline_core::compat::{Descriptor, Setup, Verdict, compare};
use crustline_core::record::SubjectId;
use serde::Serialize;

use crate::brand::Brand;
use crate::history::{Ban, History};
use crate::problem::Problem;
use crate::text::clean;

#[derive(Clone, Debug, Serialize)]
pub struct List {
    pub servers: Vec<Server>,
    /// How many Hubs were asked.
    pub asked: usize,
    /// Why the Hubs could not be read. The saved servers are there anyway.
    pub problem: Option<Problem>,
}

/// `name`, `players`, `max_players`, `languages`, `mode` and the text of a ban
/// are the word of the server.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Server {
    pub id: String,
    pub name: String,
    /// `None` if no Hub lists the server at the moment.
    pub players: Option<u64>,
    pub max_players: Option<u64>,
    /// How many Hubs list it.
    pub hubs: usize,
    /// The player has joined before, so the server can be reached without a
    /// Hub.
    pub is_saved: bool,
    /// Codes such as `en`.
    pub languages: Vec<String>,
    /// How it is played, such as `Roleplay`.
    pub mode: Option<String>,
    pub is_favourite: bool,
    /// When the player was there last, in Unix milliseconds.
    pub played: Option<u64>,
    pub ban: Option<Ban>,
    pub fit: Fit,
    /// Why the game does not fit.
    pub reasons: Vec<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Fit {
    Yes,
    No,
    Unknown,
}

/// Puts what the Hubs returned and what is saved into one list.
pub fn list(
    brand: &Brand,
    setup: &Setup,
    profile: Option<&Profile>,
    history: &History,
    found: &Found,
) -> Vec<Server> {
    let is_wanted = |id: SubjectId, game: &str| {
        game == brand.game.id && (brand.servers.is_empty() || brand.servers.contains(&id))
    };
    let mut servers = BTreeMap::new();
    for (id, saved) in profile.iter().flat_map(|profile| profile.servers()) {
        if let Some(announcement) = saved.announcement()
            && is_wanted(id, &announcement.game)
        {
            servers.insert(id.0, saved_server(id, &announcement, setup));
        }
    }
    for server in &found.catalog.servers {
        if is_wanted(server.id, &server.announcement.game) {
            let is_saved = servers.contains_key(&server.id.0);
            servers.insert(server.id.0, listed_server(server, setup, is_saved));
        }
    }
    let mut servers: Vec<_> = servers.into_iter().collect();
    // The owner's order, and otherwise the servers where people are. A saved
    // server that no Hub lists comes last.
    servers.sort_by_key(|(id, server)| {
        let place = brand.servers.iter().position(|wanted| wanted.0 == *id);
        let players = server.players.map_or((1, 0), |players| (0, players));
        (place, players.0, std::cmp::Reverse(players.1))
    });
    let mut servers: Vec<_> = servers.into_iter().map(|(_, server)| server).collect();
    for server in &mut servers {
        server.is_favourite = history.favourites.contains(&server.id);
        server.played = history.played.get(&server.id).copied();
        server.ban = history.bans.get(&server.id).cloned();
    }
    servers
}

/// Where a server answers the sign-in, the preferred address first.
pub fn sign_in_address(endpoints: &[Endpoint]) -> Option<(String, u16)> {
    let is_node = |endpoint: &&Endpoint| {
        endpoint.purpose == Purpose::Node && endpoint.transport == Transport::Tcp
    };
    let first = endpoints.iter().filter(is_node);
    let first = first.min_by_key(|endpoint| endpoint.priority)?;
    Some((first.host.clone(), first.port))
}

fn saved_server(id: SubjectId, announcement: &Announcement, setup: &Setup) -> Server {
    let (fit, reasons) = fit(announcement, setup);
    Server {
        id: hex::encode(id.0),
        name: clean(&announcement.name),
        players: None,
        max_players: None,
        hubs: 0,
        is_saved: true,
        languages: announcement.about.languages.clone(),
        mode: announcement.about.mode.as_deref().map(clean),
        is_favourite: false,
        played: None,
        ban: None,
        fit,
        reasons,
    }
}

fn listed_server(server: &catalog::Server, setup: &Setup, is_saved: bool) -> Server {
    let announcement = &server.announcement;
    Server {
        players: Some(announcement.players),
        max_players: Some(announcement.max_players),
        hubs: server.hubs.len(),
        is_saved,
        ..saved_server(server.id, announcement, setup)
    }
}

fn fit(announcement: &Announcement, setup: &Setup) -> (Fit, Vec<String>) {
    let unknown = Descriptor::default();
    let server = announcement.compat.as_ref().unwrap_or(&unknown);
    let findings = compare(&announcement.game, server, setup);
    let fit = match findings.verdict() {
        Verdict::Compatible => Fit::Yes,
        Verdict::Incompatible => Fit::No,
        Verdict::Unknown => Fit::Unknown,
    };
    let reasons = findings.incompatible.iter().map(|reason| clean(reason));
    (fit, reasons.collect())
}
