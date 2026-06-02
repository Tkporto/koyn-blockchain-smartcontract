const { ethers, network } = require("hardhat");
const fs = require("fs");

async function main() {
  const [deployer] = await ethers.getSigners();

  console.log("Deploying com a conta:", deployer.address);
  console.log("Saldo:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH");

  // A carteira do deployer é também a carteira da plataforma Koyn
  const platformWallet = deployer.address;
  const platformFeeBps = 200; // 2% por ingresso vendido

  console.log("\nParâmetros:");
  console.log("  platformWallet :", platformWallet);
  console.log("  platformFeeBps :", platformFeeBps, "(2%)");

  const Factory = await ethers.getContractFactory("KoynTicket");
  console.log("\nDeployando KoynTicket...");

  const contract = await Factory.deploy(platformWallet, platformFeeBps);
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log("\nKoynTicket deployado em:", address);
  console.log("Veja no Etherscan: https://sepolia.etherscan.io/address/" + address);

  const info = {
    address,
    network: network.name,
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    platformWallet,
    platformFeeBps,
  };
  fs.writeFileSync("deployment.json", JSON.stringify(info, null, 2));
  console.log("\nEndereço salvo em deployment.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
