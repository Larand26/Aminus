import loadEnv from "./loadEnv.js";

loadEnv();

class MySQLConfig {
  constructor() {
    this.host = process.env.MYSQL_HOST || "localhost";
    this.port = Number(process.env.MYSQL_PORT || 3306);
    this.user = process.env.MYSQL_USER;
    this.password = process.env.MYSQL_PASSWORD;
    this.database = process.env.MYSQL_DATABASE;

    // Banco `catalog` (fotos) fica em outro servidor. Cada MYSQL_CATALOG_* vazio
    // cai no valor equivalente do MySQL principal.
    this.catalog = {
      host: process.env.MYSQL_CATALOG_HOST || this.host,
      port: Number(process.env.MYSQL_CATALOG_PORT || this.port),
      user: process.env.MYSQL_CATALOG_USER || this.user,
      password: process.env.MYSQL_CATALOG_PASSWORD || this.password,
      database: process.env.MYSQL_CATALOG_DATABASE || "catalog",
    };
  }
}

export default new MySQLConfig();
