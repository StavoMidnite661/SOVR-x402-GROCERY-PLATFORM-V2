require("@nomicfoundation/hardhat-toolbox");
require("@nomiclabs/hardhat-etherscan");
require("@nomiclabs/hardhat-solhint");
require("@openzeppelin/hardhat-upgrades");
require("hardhat-contract-sizer");
require("hardhat-gas-reporter");
require("solidity-coverage");
require("hardhat-ignore-warnings");

require("dotenv").config();

// This is a sample Hardhat task to verify contracts on Etherscan
task("verify:contract", "Verify a deployed contract on Etherscan")
  .addParam("address", "The contract address to verify")
  .addParam("constructorArguments", "Constructor arguments for verification")
  .setAction(async (taskArgs, hre) => {
    console.log("Verifying contract on Etherscan...");
    await hre.run("verify:verify", {
      address: taskArgs.address,
      constructorArguments: taskArgs.constructorArguments || [],
    });
  });

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true, // Enable IR-based code generator (B肋设置)
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
      gas: "auto",
      blockGasLimit: 30000000,
      allowUnlimitedContractSize: false,
      timeout: 40000,
      accounts: {
        mnemonic: "test test test test test test test test test test test junk",
        accountsBalance: "10000000000000000000000", // 10,000 ETH
      },
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    testnet: {
      url: process.env.TESTNET_RPC_URL || "",
      accounts: process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [],
      chainId: 11155111, // Sepolia testnet
      gasPrice: 20000000000, // 20 gwei
      gas: 2100000,
    },
    mainnet: {
      url: process.env.MAINNET_RPC_URL || "",
      accounts: process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [],
      gasPrice: 20000000000, // 20 gwei
      gas: 2100000,
    },
  },
  etherscan: {
    apiKey: {
      // Ethereum
      mainnet: process.env.ETHERSCAN_API_KEY || "",
      // Sepolia testnet
      sepolia: process.env.ETHERSCAN_API_KEY || "",
      // Arbitrum
      arbitrumOne: process.env.ARBISCAN_API_KEY || "",
      arbitrumTestnet: process.env.ARBISCAN_API_KEY || "",
      // Polygon
      polygon: process.env.POLYGONSCAN_API_KEY || "",
      polygonMumbai: process.env.POLYGONSCAN_API_KEY || "",
      // BSC
      bsc: process.env.BSCSCAN_API_KEY || "",
      bscTestnet: process.env.BSCSCAN_API_KEY || "",
      // Optimism
      optimisticEthereum: process.env.OPTIMISTIC_ETHERSCAN_API_KEY || "",
      optimisticTestnet: process.env.OPTIMISTIC_ETHERSCAN_API_KEY || "",
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS !== undefined,
    currency: "USD",
    outputFile: "gas-report.txt",
    noColors: true,
    coinmarketcap: process.env.COINMARKETCAP_API_KEY,
  },
  contractSizer: {
    alphaSort: true,
    disambiguatePaths: false,
    runOnCompile: true,
    strict: true,
  },
  coverage: {
    exclude: [
      "mock/",
      "test/",
      "scripts/",
      "interfaces/",
      "libraries/",
    ],
    src: "contracts",
    reporter: ["html", "lcov", "text", "json", "covdata"],
    threshold: {
      default: {
        branches: 80,
        functions: 85,
        lines: 85,
        statements: 85,
      },
    },
  },
  slither: {
    filterPaths: ["mock", "test", "scripts", "interfaces"],
    compilationUnits: 1,
    quiet: false,
  },
  mocha: {
    timeout: 100000,
  },
};