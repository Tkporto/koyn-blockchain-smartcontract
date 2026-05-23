const { ethers, network } = require("hardhat");
const fs = require("fs");

async function main() {
  const [deployer] = await ethers.getSigners();

  console.log("Deploying com a conta:", deployer.address);
  console.log("Saldo:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH");

  const Factory = await ethers.getContractFactory("KoynTicket");
  console.log("\nDeployando KoynTicket...");

  const contract = await Factory.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log("\nKoynTicket deployado em:", address);
  console.log("Veja no Etherscan: https://sepolia.etherscan.io/address/" + address);

  const info = {
    address,
    network: network.name,
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
  };
  fs.writeFileSync("deployment.json", JSON.stringify(info, null, 2));
  console.log("\nEndereço salvo em deployment.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
