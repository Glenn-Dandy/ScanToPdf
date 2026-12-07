<?php

declare(strict_types=1);

namespace OCA\ScanToPdf\Command;

use OCP\IUserManager;
use OCP\IUserSession;
use OCP\SystemTag\ISystemTagObjectMapper;
use OCP\SystemTag\TagNotFoundException;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

// Runs in a process of its own: the flow check for tags remembers the tags of a file per process,
// so in the scan process a flow reacting to the new tag would still see the file without it
class TagFile extends Command {
    public function __construct(
        private ISystemTagObjectMapper $tagMapper,
        private IUserManager $userManager,
        private IUserSession $userSession,
    ) {
        parent::__construct();
    }

    protected function configure(): void {
        $this->setName('scantopdf:tag')
            ->setDescription('Internal: sets the tag on a scanned PDF')
            ->addArgument('file', InputArgument::REQUIRED, 'File ID')
            ->addArgument('tag', InputArgument::REQUIRED, 'Tag ID')
            ->addArgument('user', InputArgument::REQUIRED, 'Owner of the file');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int {
        // Flows of the user only apply with the user set
        $user = $this->userManager->get((string)$input->getArgument('user'));
        if ($user !== null) {
            $this->userSession->setVolatileActiveUser($user);
        }
        try {
            $this->tagMapper->assignTags((string)(int)$input->getArgument('file'), 'files', [(string)$input->getArgument('tag')]);
        } catch (TagNotFoundException) {
            $output->writeln('The tag no longer exists');
            return 1;
        }
        return 0;
    }
}
