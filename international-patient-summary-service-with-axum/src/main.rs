//! The service's entry point: `start`, `db`, `task`, `check`, and `health`, as Axa's command line has them.
//! `task key-new` makes the owner's access key; `task key-revoke` removes it.

use std::process::ExitCode;

use axa::{
    Environment, Error, Result,
    cli::{self, Cli, Command, DbCommand},
    config::{Config, Defaults},
    logger, postgres_sqlx, server,
};
use ips_service::{MIGRATOR, app, auth, context, crypto, defaults};

#[tokio::main]
async fn main() -> ExitCode {
    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("error: {error}");
            ExitCode::FAILURE
        }
    }
}

async fn run() -> Result<()> {
    // S-PQC-1: first, so that a provider without the hybrid is never installed unseen.
    crypto::install_provider()?;
    let cli = cli::parse(
        env!("CARGO_PKG_NAME"),
        env!("CARGO_PKG_VERSION"),
        env!("CARGO_PKG_DESCRIPTION"),
    );
    let environment = cli
        .environment
        .as_deref()
        .map_or_else(Environment::from_env, Environment::parse);
    let defaults = defaults();
    match cli.command {
        Command::Check => {
            let config = load(&cli, &environment, &defaults)?;
            auth::require_loopback(&config.server.binding)?;
            // Axa redacts secrets in settings(). Report the same overrides start uses.
            println!(
                "APP_ENV={}",
                axa::config::redact("APP_ENV", &environment.to_string())
            );
            for (name, value) in config.settings() {
                println!("{name}={value}");
            }
            for warning in &config.logger.warnings {
                println!("warning: {warning}");
            }
            Ok(())
        }
        // `health` asks the server on this machine, for an image with no curl; it connects to nothing else.
        Command::Health { ready, port } => cli::health(&environment, &defaults, ready, port).await,
        // No logger: standard output carries only the key.
        Command::Task { ref name, .. } => match name.as_deref() {
            None => {
                println!("key-new\tmake the access key, replacing any earlier one");
                println!("key-revoke\tremove the access key");
                Ok(())
            }
            Some(name @ ("key-new" | "key-revoke")) => {
                let config = load(&cli, &environment, &defaults)?;
                let pool = axa::db::connect(&config.database).await?;
                task(&pool, name).await
            }
            Some(other) => Err(Error::string(&format!("no task named {other:?}"))),
        },
        Command::Start { worker, all, .. } => {
            let config = load(&cli, &environment, &defaults)?;
            logger::init(env!("CARGO_CRATE_NAME"), &config.logger);
            if worker || all {
                return Err(Error::string("this service has no job worker"));
            }
            // S-SAFE-1: never reachable from another machine.
            auth::require_loopback(&config.server.binding)?;
            let pool = axa::db::connect(&config.database).await?;
            if config.database.auto_migrate {
                postgres_sqlx::migrate(&pool, &MIGRATOR)
                    .await
                    .map_err(Error::wrap)?;
            }
            let server_config = config.server.clone();
            let router = app(context(environment, pool, config))?;
            server::serve(router, &server_config).await
        }
        Command::Db { ref command } => {
            let mut config = Config::from_env(&environment, &defaults)?;
            config.apply_cli(&cli);
            logger::init(env!("CARGO_CRATE_NAME"), &config.logger);
            let pool = axa::db::connect(&config.database).await?;
            database(&pool, command).await
        }
    }
}

/// The configuration, with the command line's overrides, listening on `localhost` unless
/// told otherwise: Axa would listen on every interface in production.
fn load(cli: &Cli, environment: &Environment, defaults: &Defaults) -> Result<Config> {
    let mut config = Config::from_env(environment, defaults)?;
    if std::env::var_os("BINDING").is_none() {
        "localhost".clone_into(&mut config.server.binding);
    }
    config.apply_cli(cli);
    Ok(config)
}

/// Carry out `task`: make or remove the owner's access key (S-AUTH-2).
async fn task(pool: &axa::context::Db, name: &str) -> Result<()> {
    if name == "key-new" {
        let key = auth::new_key(pool).await?;
        eprintln!("Your new access key, shown only now. It replaces any earlier one:");
        println!("{key}");
    } else {
        auth::revoke_key(pool).await?;
        eprintln!("The access key is removed.");
    }
    Ok(())
}

/// Carry out a `db` command. `cli::parse` has already refused `down`, `reset`, and
/// `truncate` outside development and test, and without `AXA_DESTROY_DATA=true`.
async fn database(pool: &axa::context::Db, command: &DbCommand) -> Result<()> {
    match command {
        DbCommand::Migrate => postgres_sqlx::migrate(pool, &MIGRATOR)
            .await
            .map_err(Error::wrap),
        DbCommand::Down { steps } => postgres_sqlx::revert(pool, &MIGRATOR, *steps)
            .await
            .map_err(Error::wrap),
        DbCommand::Reset => postgres_sqlx::dangerously_recreate(pool, &MIGRATOR)
            .await
            .map_err(Error::wrap),
        DbCommand::Truncate => Ok(postgres_sqlx::truncate(pool, ips_service::store::TABLES).await?),
        DbCommand::Status => {
            for migration in postgres_sqlx::status(pool, &MIGRATOR).await? {
                let mark = if migration.applied {
                    "applied"
                } else {
                    "pending"
                };
                println!("{mark}\t{}\t{}", migration.version, migration.description);
            }
            Ok(())
        }
    }
}
