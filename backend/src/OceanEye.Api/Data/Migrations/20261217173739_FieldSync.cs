using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OceanEye.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class FieldSync : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ClientId",
                table: "observations",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Equipment",
                table: "observations",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_observations_ClientId",
                table: "observations",
                column: "ClientId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_observations_ClientId",
                table: "observations");

            migrationBuilder.DropColumn(
                name: "ClientId",
                table: "observations");

            migrationBuilder.DropColumn(
                name: "Equipment",
                table: "observations");
        }
    }
}
