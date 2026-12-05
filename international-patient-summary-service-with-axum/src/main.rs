//! The service's entry point: `start`, `db`, `task`, `check`, and `health`, as Axa's command line has them.

use std::process::ExitCode;

use axa::{
    Environment, Error, Result,
    cli::{self, Command, DbCommand},
    config::Config,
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
    // S-PQC-1: first, since Axa installs `ring` wherever no provider is installed yet.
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
            cli::check(&environment, &defaults)?;
            auth::validate_env(&environment)
        }
        // `health` asks the server on this machine, for an image with no curl; it connects to nothing else.
        Command::Health { ready, port } => cli::health(&environment, &defaults, ready, port).await,
        Command::Task { .. } => Err(Error::string("this service has no tasks")),
        Command::Start { worker, all, .. } => {
            let mut config = Config::from_env(&environment, &defaults)?;
            config.apply_cli(&cli);
            logger::init(env!("CARGO_CRATE_NAME"), &config.logger);
            if worker || all {
                return Err(Error::string("this service has no job worker"));
            }
            // S-SAFE-1: outside development and test, no authenticator means no start.
            let auth = auth::from_env(&environment)?;
            let pool = axa::db::connect(&config.database).await?;
            if config.database.auto_migrate {
                postgres_sqlx::migrate(&pool, &MIGRATOR)
                    .await
                    .map_err(Error::wrap)?;
            }
            let server_config = config.server.clone();
            let router = app(context(environment, pool, config, &auth), &auth)?;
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
